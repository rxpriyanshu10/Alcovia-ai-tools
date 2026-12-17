import express, { type ErrorRequestHandler } from 'express'
import { z } from 'zod'
import { authorize, identity, ToolError } from './access.ts'
import { load } from './data.ts'
import { reads } from './reads.ts'
import { actions } from './actions.ts'

// Let the strict tool schema see every original key, including __proto__.
const envelope = identity.extend({ args: z.unknown() }).strict()

export function createApp(path = 'actions_log.jsonl') {
  return createService(path).app
}

export function createService(path: string) {
  let db = load()
  let tools = [...reads, ...actions(db, path)]
  const app = express()
  app.disable('x-powered-by')
  app.disable('etag')
  app.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  app.use(express.json({ limit: '32kb' }))
  const definitions = tools.map((t) => t.definition)
  app.get('/tools', (_req, res) => res.json(definitions))
  app.post('/reset', (_req, res) => {
    const fresh = load()
    tools = [...reads, ...actions(fresh, path, 'reset')]
    db = fresh
    res.json({ ok: true, data: {} })
  })
  app.post('/tools/:name', (req, res) => {
    const tool = tools.find((t) => t.definition.name === req.params.name)
    if (!tool) throw new ToolError('not_found', 'Unknown tool. See GET /tools.')
    const body = envelope.safeParse(req.body)
    if (!body.success)
      throw new ToolError('invalid_request', 'Provide caller_id, role and an args object.')
    const { args, ...caller } = body.data
    const scope = authorize(db, caller)
    res.json({ ok: true, data: tool.invoke({ db, scope, caller }, args) })
  })
  app.use(() => {
    throw new ToolError('not_found', 'Unknown endpoint.')
  })
  const errors: ErrorRequestHandler = (err, _req, res, _next) => {
    const known = err instanceof ToolError
    const malformed = err.status >= 400 && err.status < 500
    const code = known ? err.code : 'invalid_request'
    const message = known
      ? err.message
      : malformed
        ? 'Invalid JSON request.'
        : 'Unable to complete request.'
    res.status(known ? 200 : malformed ? 400 : 500).json({ ok: false, error: { code, message } })
  }
  app.use(errors)
  return { app, definitions }
}
