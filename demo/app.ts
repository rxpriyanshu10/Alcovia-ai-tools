import express, { type ErrorRequestHandler } from 'express'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { createService } from '../src/app.ts'
import { openapi } from './openapi.ts'

const assets = fileURLToPath(new URL('./assets/', import.meta.url))
const resolve = createRequire(import.meta.url).resolve
const minute = 60000
type Options = {
  clock?: () => number
  capacity?: number
  ttl?: number
  perMinute?: number
  secure?: boolean
}
type Sandbox = {
  service: ReturnType<typeof createService>
  path: string
  last: number
  window: number
  requests: number
  total: number
}

export function createDemo({
  clock = () => performance.now(),
  capacity = 32,
  ttl = 15 * minute,
  perMinute = 60,
  secure = false,
}: Options = {}) {
  // Only infrastructure expiry uses elapsed time. The service still uses meta.json.
  const directory = mkdtempSync(join(tmpdir(), 'alcovia-demo-'))
  // Documentation is immutable and should not occupy reviewer slots.
  const catalogPath = join(directory, 'catalog.jsonl')
  const spec = openapi(createService(catalogPath).definitions)
  rmSync(catalogPath)
  const sessions = new Map<string, Sandbox>()
  function sweep() {
    const now = clock()
    for (const [id, box] of sessions) {
      if (now - box.last >= ttl) {
        rmSync(box.path, { force: true })
        sessions.delete(id)
      }
    }
  }
  const timer = setInterval(sweep, minute)
  timer.unref()
  function close() {
    clearInterval(timer)
    sessions.clear()
    rmSync(directory, { recursive: true, force: true })
  }

  const app = express()
  app.disable('x-powered-by')
  app.disable('etag')
  app.use((_req, res, next) => {
    res.set({
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy':
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    })
    next()
  })
  app.get('/healthz', (_req, res) => res.json({ ok: true }))
  app.get('/', (_req, res) => res.redirect('/docs'))
  app.get('/docs', (_req, res) => res.sendFile(join(assets, 'index.html')))
  for (const name of [
    'swagger-ui.css',
    'swagger-ui-bundle.js',
    'LICENSE',
    'NOTICE',
    'swagger-ui-bundle.js.LICENSE.txt',
  ]) {
    app.get('/assets/' + name, (_req, res) =>
      res.sendFile(resolve('swagger-ui-dist/' + name), {
        headers: { 'Cache-Control': 'public, max-age=3600' },
      }),
    )
  }
  app.use('/assets', express.static(assets, { index: false, redirect: false }))

  let globalStart = clock(),
    globalCount = 0
  const cookie = secure ? '__Host-alcovia' : 'alcovia'
  app.all(['/tools', '/tools/:name', '/reset', '/openapi.json'], (req, res, next) => {
    const refuse = (status: number, message: string) =>
      res.status(status).json({
        ok: false,
        error: { code: status === 403 ? 'forbidden' : 'invalid_request', message },
      })
    if (
      req.method === 'POST' &&
      (req.get('sec-fetch-site') === 'cross-site' ||
        (req.get('origin') &&
          req.get('origin') !== (secure ? 'https://' : 'http://') + req.get('host')))
    ) {
      return refuse(403, 'Use the demo from its own origin.')
    }
    const now = clock()
    if (now - globalStart >= minute) {
      globalCount = 0
      globalStart = now
    }
    if (++globalCount > 600) return refuse(429, 'Demo is busy. Retry in a minute.')
    if (req.method === 'GET' && req.path === '/openapi.json') return res.json(spec)
    sweep()
    let id =
      req.headers.cookie
        ?.split(';')
        .map((c) => c.trim())
        .find((c) => c.startsWith(cookie + '='))
        ?.slice(cookie.length + 1) ?? ''
    let box = sessions.get(id)
    if (!box) {
      if (sessions.size >= capacity)
        return refuse(503, 'All sandboxes are in use. Try again later.')
      id = randomBytes(32).toString('hex')
      const path = join(directory, id + '.jsonl')
      box = { service: createService(path), path, last: now, window: now, requests: 0, total: 0 }
      sessions.set(id, box)
      res.cookie(cookie, id, { httpOnly: true, sameSite: 'strict', secure, path: '/' })
    }
    if (now - box.window >= minute) {
      box.window = now
      box.requests = 0
    }
    if (++box.requests > perMinute)
      return refuse(429, 'Wait one minute before making more requests.')
    if (box.total >= 240 && req.path !== '/reset')
      return refuse(429, 'Sandbox request limit reached. Reset to continue.')
    box.last = now
    box.total++
    if (req.method === 'POST' && req.path === '/reset') {
      const current = box
      res.on('finish', () => {
        if (res.statusCode === 200) current.total = 0
      })
    }
    return box.service.app(req, res, next)
  })
  app.use((_req, res) => res.sendStatus(404))
  const handle: ErrorRequestHandler = (_err, _req, res, _next) => {
    res
      .status(500)
      .json({ ok: false, error: { code: 'invalid_request', message: 'Unable to open sandbox.' } })
  }
  app.use(handle)
  return { app, directory, sweep, close }
}
