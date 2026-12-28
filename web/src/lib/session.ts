import { useQuery } from '@tanstack/react-query'
import { apiRequest, ApiError } from './api'
import type { AuthUser } from './types'

export async function fetchSession(): Promise<AuthUser | null> {
  try {
    const res = await apiRequest<{ user: AuthUser }>('/api/auth/session')
    return res.user
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null
    throw err
  }
}

export const sessionQueryKey = ['session'] as const

export function useSession() {
  return useQuery({
    queryKey: sessionQueryKey,
    queryFn: fetchSession,
    staleTime: 30_000,
    retry: false,
  })
}

export function safeNextPath(raw: string | null): string | null {
  if (!raw) return null
  if (!raw.startsWith('/')) return null
  if (raw.startsWith('//') || raw.startsWith('/\\')) return null
  if (raw.startsWith('/login') || raw.startsWith('/signup')) return null
  if (/[\u0000-\u001f]/.test(raw)) return null
  return raw
}

export async function logoutRequest(): Promise<void> {
  await apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' })
}

// While signing out, ProtectedLayout must not race the /login navigation with
// a /login?next=… redirect after the cached session is cleared.
let signingOut = false

export function beginSigningOut(): void {
  signingOut = true
}

export function endSigningOut(): void {
  signingOut = false
}

export function isSigningOut(): boolean {
  return signingOut
}
