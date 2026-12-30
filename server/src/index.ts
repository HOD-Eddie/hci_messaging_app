import fastify from 'fastify'
import fastifyCookie from '@fastify/cookie'
import fastifyStatic from '@fastify/static'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { config } from './config.js'
import { openDb } from './db/connection.js'
import { migrate } from './db/migrate.js'
import { apiError, registerHttpRoutes } from './http/routes.js'
import { registerGateway } from './ws/gateway.js'

const cfg = config()
const db = openDb()
await migrate(db)

const app = fastify({
  logger: {
    level: cfg.logLevel,
    redact: ['req.headers.cookie', 'res.headers.set-cookie'],
  },
})

await app.register(fastifyCookie)

app.addHook('preHandler', async (request) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return
  const origin = request.headers.origin
  if (typeof origin !== 'string' || origin.length === 0) return
  if (cfg.allowedOrigins.includes(origin)) return
  try {
    if (new URL(origin).host === request.headers.host) return
  } catch {
    // fall through to rejection
  }
  throw apiError(403, 'FORBIDDEN_ORIGIN', 'Request origin is not allowed.')
})

app.setErrorHandler((error, _request, reply) => {
  const err = error as {
    statusCode?: unknown
    code?: unknown
    retryAfterMs?: unknown
    message?: string
    name?: string
  }
  const statusCode = typeof err.statusCode === 'number' ? err.statusCode : 500
  const rawCode = err.code
  const fastifyCode = typeof rawCode === 'string' && rawCode.startsWith('FST_')
  const code =
    statusCode >= 500
      ? 'INTERNAL'
      : fastifyCode || typeof rawCode !== 'string'
        ? statusCode === 404
          ? 'NOT_FOUND'
          : 'INVALID_REQUEST'
        : rawCode
  const message =
    statusCode >= 500
      ? 'Something went wrong. Try again.'
      : fastifyCode || typeof rawCode !== 'string'
        ? statusCode === 404
          ? 'Not found.'
          : 'Check the request and try again.'
        : (err.message ?? 'Check the request and try again.')
  const retryAfterMs = err.retryAfterMs
  if (statusCode >= 500) {
    app.log.error(
      {
        errorName: err.name,
        errorCode: typeof rawCode === 'string' ? rawCode : undefined,
      },
      'request failed'
    )
  }
  return reply.status(statusCode).send({
    code,
    message,
    ...(typeof retryAfterMs === 'number' ? { retryAfterMs } : {}),
  })
})

registerHttpRoutes(app, db, cfg)

const webDist =
  process.env.WEB_DIST ??
  fileURLToPath(new URL('../../web/dist', import.meta.url))

if (existsSync(webDist)) {
  await app.register(fastifyStatic, { root: webDist, prefix: '/' })
  app.setNotFoundHandler((request, reply) => {
    const isApi = request.url.startsWith('/api') || request.url.startsWith('/ws')
    if (
      request.method === 'GET' &&
      !isApi &&
      request.headers.accept?.includes('text/html')
    ) {
      return reply.type('text/html').sendFile('index.html')
    }
    return reply.status(404).send({ code: 'NOT_FOUND', message: 'Not found.' })
  })
}

const gateway = await registerGateway(app, db, cfg)

const address = await app.listen({ port: cfg.port, host: cfg.host })
app.log.info({ address }, 'hci-messenger server listening')

async function shutdown(signal: string): Promise<void> {
  app.log.info({ signal }, 'shutting down')

  gateway.close()

  try {
    await app.close()
  } finally {
    await db.end()
  }
}


for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    void shutdown(signal).catch((error) => {
      app.log.error(error, 'shutdown failed')
      process.exitCode = 1
    })
  })
}
