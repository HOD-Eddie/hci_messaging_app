export class ApiError extends Error {
  status: number
  code: string
  retryAfterMs?: number

  constructor(
    status: number,
    code: string,
    message: string,
    retryAfterMs?: number
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.retryAfterMs = retryAfterMs
  }
}

export interface ApiRequestOptions {
  method?: string
  body?: unknown
  signal?: AbortSignal
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      method: options.method ?? 'GET',
      credentials: 'same-origin',
      headers:
        options.body !== undefined
          ? { 'Content-Type': 'application/json' }
          : undefined,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    })
  } catch {
    throw new ApiError(
      0,
      'NETWORK',
      "Can't reach the server. Check your connection and try again."
    )
  }

  const text = await response.text()
  let data: unknown = null
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      data = null
    }
  }

  if (!response.ok) {
    const err = data as {
      code?: string
      message?: string
      retryAfterMs?: number
    } | null
    throw new ApiError(
      response.status,
      err?.code ?? 'REQUEST_FAILED',
      err?.message ?? 'Something went wrong. Try again.',
      typeof err?.retryAfterMs === 'number' ? err.retryAfterMs : undefined
    )
  }

  return data as T
}

export function rateLimitMessage(retryAfterMs: number | undefined): string {
  const seconds = Math.max(1, Math.ceil((retryAfterMs ?? 30000) / 1000))
  return `Too many attempts. Try again in ${seconds} seconds.`
}
