import { createDemo } from './app.ts'

const port = Number(process.env.PORT ?? 3001)
const host = process.env.HOST ?? '127.0.0.1'
const demo = createDemo({ secure: process.env.DEMO_HTTPS === 'true' })
const server = demo.app.listen(port, host, () =>
  console.log(`Alcovia demo listening on ${host}:${port}/docs`),
)
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => server.close(() => demo.close()))
}
