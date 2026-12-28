export type ThemePreference = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

const STORAGE_KEY = 'hci-theme'
const listeners = new Set<() => void>()
const darkMedia =
  typeof window !== 'undefined'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null

export function getThemePreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored === 'light' || stored === 'dark' || stored === 'system') {
      return stored
    }
  } catch {
    // storage unavailable
  }
  return 'system'
}

export function resolveTheme(preference: ThemePreference): ResolvedTheme {
  if (preference === 'system') return darkMedia?.matches ? 'dark' : 'light'
  return preference
}

export function applyTheme(preference: ThemePreference = getThemePreference()): void {
  const resolved = resolveTheme(preference)
  document.documentElement.dataset.theme = resolved
  document.documentElement.style.colorScheme = resolved
}

export function setThemePreference(preference: ThemePreference): void {
  try {
    localStorage.setItem(STORAGE_KEY, preference)
  } catch {
    // storage unavailable; still apply for this session
  }
  applyTheme(preference)
  listeners.forEach((listener) => listener())
}

export function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function initTheme(): () => void {
  applyTheme()
  const onChange = () => {
    if (getThemePreference() === 'system') {
      applyTheme('system')
      listeners.forEach((listener) => listener())
    }
  }
  darkMedia?.addEventListener('change', onChange)
  return () => darkMedia?.removeEventListener('change', onChange)
}
