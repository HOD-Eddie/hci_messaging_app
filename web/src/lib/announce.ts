let region: HTMLElement | null = null
let timer: number | undefined

export function registerLiveRegion(element: HTMLElement | null): void {
  region = element
}

export function announce(message: string): void {
  if (!region) return
  region.textContent = ''
  window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    if (region) region.textContent = message
  }, 30)
}
