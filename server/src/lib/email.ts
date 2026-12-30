
import { config } from '../config.js'

export async function sendLoginCodeEmail(
  to: string,
  code: string,
  expiresInMinutes: number
): Promise<void> {
  const cfg = config()

  if (!cfg.emailWebhookUrl || !cfg.emailWebhookSecret) {
    throw new Error('Email webhook configuration is missing.')
  }

  const response = await fetch(cfg.emailWebhookUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      secret: cfg.emailWebhookSecret,
      to,
      code,
      expiresInMinutes,
    }),
    signal: AbortSignal.timeout(15000),
  })

  if (!response.ok) {
    throw new Error(`Email webhook returned HTTP ${response.status}.`)
  }

  const result = await response.json() as {
    ok?: boolean
    error?: string
  }

  if (!result.ok) {
    throw new Error(`Email delivery failed: ${result.error ?? 'unknown error'}`)
  }
}
