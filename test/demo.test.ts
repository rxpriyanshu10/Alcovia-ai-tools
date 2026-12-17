import { afterEach, expect, it } from 'vitest'
import request from 'supertest'
import { createDemo } from '../demo/app.ts'
import { readdirSync } from 'node:fs'

let now = 0
let demo: ReturnType<typeof createDemo>
function start(config = {}) {
  now = 0
  demo = createDemo({ clock: () => now, ...config })
  return request.agent(demo.app)
}
afterEach(() => demo.close())
const move = {
  caller_id: 'P014',
  role: 'parent',
  args: { session_id: 'S005', new_datetime: '2026-12-28T17:30:00+05:30' },
}
const list = {
  caller_id: 'P014',
  role: 'parent',
  args: { student_id: 'ST014', status: 'upcoming' },
}
const starts = async (client: ReturnType<typeof start>) =>
  (await client.post('/tools/list_sessions').send(list)).body.data.sessions.map(
    (s: { start: string }) => s.start,
  )

it('serves local assets and a contract derived from the live registry', async () => {
  const client = start({ perMinute: 150 })
  await client.get('/docs').expect(200, /Swagger|swagger/)
  await client.get('/assets/swagger-ui-bundle.js').expect(200)
  for (const url of [
    '/data/sessions.json',
    '/actions_log.jsonl',
    '/assets/package.json',
    '/assets/../src/app.ts',
  ])
    await client.get(url).expect(404)
  const spec = (await client.get('/openapi.json').expect(200)).body
  expect(spec.openapi).toBe('3.1.0')
  expect(Object.keys(spec.paths)).toHaveLength(10)
  const catalog = (await client.get('/tools')).body
  for (const tool of catalog) {
    const op = spec.paths['/tools/' + tool.name].post
    const json = op.requestBody.content['application/json']
    expect(json.schema.properties.args).toEqual(tool.parameters)
    expect(json.schema.required).toEqual(['caller_id', 'role', 'args'])
    expect(Object.keys(json.examples).length).toBeGreaterThanOrEqual(2)
    expect(op.description).toContain(tool.description)
    for (const sample of Object.values(json.examples) as { value: object; 'x-outcome': string }[]) {
      await client.post('/reset').send({}).expect(200)
      const { body } = await client.post('/tools/' + tool.name).send(sample.value)
      expect(body.ok ? 'ok' : body.error.code, JSON.stringify(sample.value)).toBe(
        sample['x-outcome'],
      )
    }
  }
})

it('runs the published four-step sequence and verifies the changed time over HTTP', async () => {
  const client = start()
  const { paths } = (await client.get('/openapi.json')).body
  const run = async (tool: string, key: string) => {
    const route = '/tools/' + tool
    const sample = paths[route].post.requestBody.content['application/json'].examples[key]
    return (await client.post(route).send(sample.value)).body
  }
  for (const key of ['standard', 'second', 'third']) {
    const result = await run('reschedule_session', key)
    expect(result.ok).toBe(true)
    const actual = await run('list_sessions', 'verify')
    expect(actual.data.sessions).toContainEqual(result.data.session)
  }
  expect((await run('reschedule_session', 'fourth')).error.message).toMatch(/limit/)
  await client.post('/reset').expect(200)
  expect((await run('reschedule_session', 'standard')).ok).toBe(true)
})

it('isolates reschedules, quotas and reset between two cookie jars', async () => {
  const a = start(),
    b = request.agent(demo.app)
  const original = await starts(b)
  const { headers } = await a.post('/tools/reschedule_session').send(move)
  expect(headers['set-cookie'][0]).toMatch(/HttpOnly.*SameSite=Strict/)
  expect(await starts(a)).toContain(move.args.new_datetime)
  expect(await starts(b)).toEqual(original)
  await b.post('/reset').send({})
  expect(await starts(a)).toContain(move.args.new_datetime)
  for (const day of [27, 26, 25]) {
    const { body } = await a
      .post('/tools/reschedule_session')
      .send({ ...move, args: { ...move.args, new_datetime: '2026-12-' + day + 'T10:00:00Z' } })
    expect(body.ok).toBe(day !== 25)
  }
  expect((await b.post('/tools/reschedule_session').send(move)).body.ok).toBe(true)
  await a.post('/reset').send({})
  expect(await starts(a)).toEqual(original)
  expect(await starts(b)).toContain(move.args.new_datetime)
})

it('bounds sandboxes and cleans expired logs without evicting an active reviewer', async () => {
  const a = start({ capacity: 1, ttl: 1000 }),
    b = request.agent(demo.app)
  await a.post('/tools/reschedule_session').send(move).expect(200)
  expect(readdirSync(demo.directory)).toHaveLength(1)
  await b.get('/tools').expect(503)
  await b.get('/openapi.json').expect(200)
  expect(await starts(a)).toContain(move.args.new_datetime)
  now = 1001
  demo.sweep()
  expect(readdirSync(demo.directory)).toHaveLength(0)
  expect(await starts(b)).not.toContain(move.args.new_datetime)
})

it('does not reserve a sandbox for documentation views or accept a client-chosen ID', async () => {
  const client = start({ secure: true })
  await client.get('/openapi.json').expect(200)
  expect(readdirSync(demo.directory)).toHaveLength(0)
  const result = await client.get('/tools').set('Cookie', '__Host-alcovia=chosen').expect(200)
  const cookie = result.headers['set-cookie'][0]
  expect(cookie).toMatch(/^__Host-alcovia=[a-f0-9]{64}; Path=\/; HttpOnly; Secure; SameSite=Strict/)
  await client.post('/reset').set('Origin', 'https://foreign.invalid').expect(403)
})

it('limits requests, expires the limit, and refuses cross-site writes', async () => {
  const client = start({ perMinute: 2 })
  await client.post('/reset').set('Sec-Fetch-Site', 'cross-site').expect(403)
  await client.get('/tools').expect(200)
  await client.get('/tools').expect(200)
  await client.post('/reset').expect(429)
  now = 60001
  await client.get('/tools').expect(200)
  await client.get('/healthz').expect(200)
})
