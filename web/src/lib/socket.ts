import {
  ServerToClientSchema,
  clientEnvelope,
  type ClientToServer,
  type ServerToClient,
} from '@hci-messenger/shared'

export type ConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'offline'

export interface SocketHandlers {
  onStatus(status: ConnectionStatus): void
  onFrame(frame: ServerToClient): void
}

const MAX_BACKOFF_MS = 30_000
const BASE_BACKOFF_MS = 500
const WATCHDOG_INTERVAL_MS = 5_000
const SILENCE_LIMIT_MS = 45_000

class ChatSocket {
  private ws: WebSocket | null = null
  private handlers: SocketHandlers | null = null
  private status: ConnectionStatus = 'idle'
  private shouldRun = false
  private readyReceived = false
  private attempt = 0
  private generation = 0
  private reconnectTimer: number | undefined
  private watchdogTimer: number | undefined
  private lastFrameAt = 0
  private listenersInstalled = false

  configure(handlers: SocketHandlers): void {
    this.handlers = handlers
  }

  getStatus(): ConnectionStatus {
    return this.status
  }

  start(): void {
    this.shouldRun = true
    this.attempt = 0
    this.installListeners()
    this.open()
  }

  stop(): void {
    this.shouldRun = false
    this.clearReconnect()
    this.clearWatchdog()
    this.closeCurrent()
    this.removeListeners()
    this.attempt = 0
    this.setStatus('idle')
  }

  reconnectNow(): void {
    if (!this.shouldRun) return
    this.clearReconnect()
    this.attempt = 0
    this.closeCurrent()
    if (!navigator.onLine) {
      this.setStatus('offline')
      return
    }
    this.open()
  }

  send(type: ClientToServer['type'], payload: unknown): boolean {
    if (
      !this.ws ||
      this.ws.readyState !== WebSocket.OPEN ||
      !this.readyReceived
    ) {
      return false
    }
    try {
      this.ws.send(clientEnvelope(type, payload))
      return true
    } catch {
      return false
    }
  }

  private setStatus(status: ConnectionStatus): void {
    if (this.status === status) return
    const previous = this.status
    this.status = status
    if (status === 'connected') this.startWatchdog()
    else if (previous === 'connected') this.clearWatchdog()
    this.handlers?.onStatus(status)
  }

  private open(): void {
    if (!this.shouldRun) return
    this.clearReconnect()
    if (!navigator.onLine) {
      this.setStatus('offline')
      return
    }
    this.closeCurrent()
    const generation = ++this.generation
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const url = `${protocol}//${window.location.host}/ws`
    this.readyReceived = false
    this.setStatus(this.attempt > 0 ? 'reconnecting' : 'connecting')

    let ws: WebSocket
    try {
      ws = new WebSocket(url)
    } catch {
      this.scheduleReconnect()
      return
    }
    this.ws = ws

    ws.onmessage = (event) => {
      if (generation !== this.generation) return
      if (typeof event.data !== 'string') return
      let parsed: unknown
      try {
        parsed = JSON.parse(event.data)
      } catch {
        return
      }
      const result = ServerToClientSchema.safeParse(parsed)
      if (!result.success) return
      const frame = result.data
      this.lastFrameAt = Date.now()
      if (frame.type === 'heartbeat') {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          try {
            this.ws.send(clientEnvelope('heartbeat.ack', frame.payload))
          } catch {
            // close handler will reconnect
          }
        }
        return
      }
      if (frame.type === 'ready') {
        this.readyReceived = true
        this.attempt = 0
        this.lastFrameAt = Date.now()
        this.setStatus('connected')
      }
      this.handlers?.onFrame(frame)
    }

    ws.onclose = () => {
      if (generation !== this.generation) return
      this.ws = null
      this.readyReceived = false
      this.clearWatchdog()
      if (!this.shouldRun) return
      this.scheduleReconnect()
    }

    ws.onerror = () => {
      // close event follows and drives reconnection
    }
  }

  private closeCurrent(): void {
    this.generation += 1
    const ws = this.ws
    this.ws = null
    this.readyReceived = false
    this.clearWatchdog()
    if (!ws) return
    ws.onopen = null
    ws.onmessage = null
    ws.onclose = null
    ws.onerror = null
    try {
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close(1000, 'client closing')
      }
    } catch {
      // ignore
    }
  }

  private scheduleReconnect(): void {
    if (!this.shouldRun) return
    if (!navigator.onLine) {
      this.setStatus('offline')
      return
    }
    this.attempt += 1
    const base = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** (this.attempt - 1))
    const delay = Math.max(200, Math.random() * base)
    this.setStatus('reconnecting')
    this.clearReconnect()
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = undefined
      this.open()
    }, delay)
  }

  private clearReconnect(): void {
    if (this.reconnectTimer !== undefined) {
      window.clearTimeout(this.reconnectTimer)
      this.reconnectTimer = undefined
    }
  }

  private startWatchdog(): void {
    this.clearWatchdog()
    this.lastFrameAt = Date.now()
    this.watchdogTimer = window.setInterval(() => {
      if (!this.shouldRun || !this.readyReceived) return
      if (Date.now() - this.lastFrameAt > SILENCE_LIMIT_MS) {
        this.closeCurrent()
        this.scheduleReconnect()
      }
    }, WATCHDOG_INTERVAL_MS)
  }

  private clearWatchdog(): void {
    if (this.watchdogTimer !== undefined) {
      window.clearInterval(this.watchdogTimer)
      this.watchdogTimer = undefined
    }
  }

  private installListeners(): void {
    if (this.listenersInstalled) return
    this.listenersInstalled = true
    window.addEventListener('online', this.onOnline)
    window.addEventListener('offline', this.onOffline)
    document.addEventListener('visibilitychange', this.onVisibility)
  }

  private removeListeners(): void {
    if (!this.listenersInstalled) return
    this.listenersInstalled = false
    window.removeEventListener('online', this.onOnline)
    window.removeEventListener('offline', this.onOffline)
    document.removeEventListener('visibilitychange', this.onVisibility)
  }

  private onOnline = (): void => {
    if (!this.shouldRun) return
    this.clearReconnect()
    this.attempt = 0
    this.open()
  }

  private onOffline = (): void => {
    if (!this.shouldRun) return
    this.clearReconnect()
    this.closeCurrent()
    this.setStatus('offline')
  }

  private onVisibility = (): void => {
    if (!this.shouldRun) return
    if (
      document.visibilityState === 'visible' &&
      this.status !== 'connected' &&
      navigator.onLine
    ) {
      this.clearReconnect()
      this.open()
    }
  }
}

export const socket = new ChatSocket()
