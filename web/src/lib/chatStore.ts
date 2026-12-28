import { create } from 'zustand'
import { Limits, type ServerToClient } from '@hci-messenger/shared'
import { announce } from './announce'
import { ApiError, apiRequest } from './api'
import { socket, type ConnectionStatus } from './socket'
import {
  clearAllLocal,
  deleteOutboxRecord,
  loadLocalState,
  saveConversations,
  saveMessages,
  saveOutboxRecord,
  type OutboxRecord,
} from './idb'
import type { AuthUser, Conversation, Message } from './types'

type Phase = 'idle' | 'hydrating' | 'ready'

export interface ChatState {
  ownerId: string | null
  phase: Phase
  conversations: Record<string, Conversation>
  messagesByConversation: Record<string, Message[]>
  loadedConversations: Record<string, boolean>
  hasMoreOlder: Record<string, boolean>
  loadingOlder: Record<string, boolean>
  outbox: Record<string, OutboxRecord>
  outboxOrder: string[]
  connection: ConnectionStatus
  activeConversationId: string | null
  windowFocused: boolean
  pendingReads: Record<string, number>

  init(user: AuthUser): Promise<void>
  reset(): void
  refreshConversations(): Promise<void>
  handleReady(): Promise<void>
  syncAll(): void
  flushOutbox(): void
  flushPendingReads(): void
  setActiveConversation(id: string | null): void
  setWindowFocused(focused: boolean): void
  loadLatestMessages(conversationId: string): Promise<void>
  loadOlderMessages(conversationId: string): Promise<void>
  markRead(conversationId: string, upToSeq?: number): void
  sendMessage(conversationId: string, text: string): boolean
  retryMessage(clientMessageId: string): void
  deleteOutboxMessage(clientMessageId: string): void
  createConversationByEmail(email: string): Promise<string>
  handleFrame(frame: ServerToClient): void
  handleStatus(status: ConnectionStatus): void
}

let initializedFor: string | null = null
let nextOutboxOrder = 1
const ackTimers = new Map<string, number>()
const latestPromises = new Map<string, Promise<void>>()
let socketConfigured = false
let syncInFlight = false
let syncQueued = false
let refreshPromise: Promise<void> | null = null
let refreshDebounce: number | undefined
let degradedSinceInit = false

function mergeMessages(existing: Message[] | undefined, incoming: Message[]): Message[] {
  const map = new Map<string, Message>()
  for (const m of existing ?? []) map.set(m.id, m)
  for (const m of incoming) map.set(m.id, m)
  return [...map.values()].sort((a, b) => a.seq - b.seq)
}

function withMessage(conv: Conversation, message: Message): Conversation {
  const isLatest = !conv.lastAt || message.createdAt >= conv.lastAt
  if (!isLatest) return conv
  return { ...conv, lastBody: message.body, lastAt: message.createdAt }
}

function clearAckTimer(clientMessageId: string): void {
  const timer = ackTimers.get(clientMessageId)
  if (timer !== undefined) {
    window.clearTimeout(timer)
    ackTimers.delete(clientMessageId)
  }
}

function startAckTimer(clientMessageId: string): void {
  clearAckTimer(clientMessageId)
  const timer = window.setTimeout(() => {
    ackTimers.delete(clientMessageId)
    const entry = useChatStore.getState().outbox[clientMessageId]
    if (!entry || entry.status !== 'sending') return
    const updated: OutboxRecord = {
      ...entry,
      status: 'failed',
      error: 'No confirmation from the server. Check your connection and try again.',
    }
    useChatStore.setState((state) => ({
      outbox: { ...state.outbox, [clientMessageId]: updated },
    }))
    void saveOutboxRecord(updated)
    announce('Message not sent. Retry available.')
  }, Limits.ackTimeoutMs)
  ackTimers.set(clientMessageId, timer)
}

function removeOutboxEntry(clientMessageId: string): OutboxRecord | null {
  clearAckTimer(clientMessageId)
  const state = useChatStore.getState()
  const removed = state.outbox[clientMessageId]
  if (!removed) return null
  const nextOutbox = { ...state.outbox }
  delete nextOutbox[clientMessageId]
  useChatStore.setState({
    outbox: nextOutbox,
    outboxOrder: state.outboxOrder.filter((id) => id !== clientMessageId),
  })
  void deleteOutboxRecord(clientMessageId)
  return removed
}

function scheduleRefresh(): void {
  if (refreshDebounce !== undefined) return
  refreshDebounce = window.setTimeout(() => {
    refreshDebounce = undefined
    void useChatStore.getState().refreshConversations()
  }, 250)
}

async function sendRead(conversationId: string, upToSeq: number): Promise<void> {
  try {
    const res = await apiRequest<{ lastReadSeq: number }>(
      `/api/conversations/${conversationId}/read`,
      { method: 'POST', body: { upToSeq } }
    )
    const state = useChatStore.getState()
    const conv = state.conversations[conversationId]
    if (!conv) return
    const pendingReads = { ...state.pendingReads }
    if (pendingReads[conversationId] !== undefined && pendingReads[conversationId] <= res.lastReadSeq) {
      delete pendingReads[conversationId]
    }
    const updated = { ...conv, lastReadSeq: Math.max(conv.lastReadSeq, res.lastReadSeq) }
    useChatStore.setState({
      conversations: { ...state.conversations, [conversationId]: updated },
      pendingReads,
    })
    void saveConversations([updated])
  } catch (err) {
    if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
      const state = useChatStore.getState()
      const pendingReads = { ...state.pendingReads }
      delete pendingReads[conversationId]
      useChatStore.setState({ pendingReads })
    }
  }
}

function ensureSocketConfigured(): void {
  if (socketConfigured) return
  socketConfigured = true
  socket.configure({
    onStatus: (status) => useChatStore.getState().handleStatus(status),
    onFrame: (frame) => useChatStore.getState().handleFrame(frame),
  })
}

function markPerformance(name: string): void {
  try {
    performance.mark(name)
  } catch {
    // performance API unavailable
  }
}

export const useChatStore = create<ChatState>((set, get) => ({
  ownerId: null,
  phase: 'idle',
  conversations: {},
  messagesByConversation: {},
  loadedConversations: {},
  hasMoreOlder: {},
  loadingOlder: {},
  outbox: {},
  outboxOrder: [],
  connection: 'idle',
  activeConversationId: null,
  windowFocused: true,
  pendingReads: {},

  async init(user) {
    if (initializedFor === user.id && get().phase === 'ready') return
    initializedFor = user.id
    ensureSocketConfigured()
    set({
      ownerId: user.id,
      phase: 'hydrating',
      conversations: {},
      messagesByConversation: {},
      loadedConversations: {},
      hasMoreOlder: {},
      loadingOlder: {},
      outbox: {},
      outboxOrder: [],
      pendingReads: {},
      activeConversationId: null,
      connection: socket.getStatus(),
      windowFocused: typeof document !== 'undefined' ? document.visibilityState === 'visible' : true,
    })

    const local = await loadLocalState(user.id)
    if (initializedFor !== user.id) return

    const conversations: Record<string, Conversation> = {}
    for (const conv of local.conversations) conversations[conv.id] = conv

    const outbox: Record<string, OutboxRecord> = {}
    const records: OutboxRecord[] = []
    for (const stored of local.outbox) {
      const record =
        stored.status === 'sending'
          ? { ...stored, status: 'queued' as const, error: undefined }
          : stored
      outbox[record.clientMessageId] = record
      records.push(record)
      if (record.status !== stored.status) void saveOutboxRecord(record)
    }
    records.sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt))
    nextOutboxOrder = records.reduce((max, record) => Math.max(max, record.order + 1), 1)

    const loaded: Record<string, boolean> = {}
    for (const convId of Object.keys(local.messages)) loaded[convId] = true

    set({
      phase: 'ready',
      conversations,
      messagesByConversation: local.messages,
      loadedConversations: loaded,
      outbox,
      outboxOrder: records.map((record) => record.clientMessageId),
    })
    // Hydrate from REST even if the real-time connection is slow or unavailable.
    void get().refreshConversations()
    socket.start()
  },

  reset() {
    socket.stop()
    initializedFor = null
    for (const id of [...ackTimers.keys()]) clearAckTimer(id)
    latestPromises.clear()
    syncInFlight = false
    syncQueued = false
    refreshPromise = null
    degradedSinceInit = false
    if (refreshDebounce !== undefined) {
      window.clearTimeout(refreshDebounce)
      refreshDebounce = undefined
    }
    set({
      ownerId: null,
      phase: 'idle',
      conversations: {},
      messagesByConversation: {},
      loadedConversations: {},
      hasMoreOlder: {},
      loadingOlder: {},
      outbox: {},
      outboxOrder: [],
      connection: 'idle',
      activeConversationId: null,
      pendingReads: {},
    })
    void clearAllLocal()
  },

  async refreshConversations() {
    if (refreshPromise) return refreshPromise
    refreshPromise = (async () => {
      try {
        const res = await apiRequest<{ conversations: Conversation[] }>(
          '/api/conversations'
        )
        const state = get()
        if (!state.ownerId) return
        const next: Record<string, Conversation> = {}
        for (const serverConv of res.conversations) {
          const existing = state.conversations[serverConv.id]
          const pending = state.pendingReads[serverConv.id] ?? 0
          const localLastRead = Math.max(pending, existing?.lastReadSeq ?? 0)
          const lastReadSeq = Math.max(serverConv.lastReadSeq, localLastRead)
          const unread = pending > serverConv.lastReadSeq ? 0 : serverConv.unread
          let lastBody = serverConv.lastBody
          let lastAt = serverConv.lastAt
          if (existing?.lastAt && (!serverConv.lastAt || existing.lastAt > serverConv.lastAt)) {
            lastBody = existing.lastBody
            lastAt = existing.lastAt
          }
          next[serverConv.id] = {
            ...serverConv,
            lastReadSeq,
            unread,
            lastBody,
            lastAt,
          }
        }
        for (const conv of Object.values(state.conversations)) {
          if (!next[conv.id]) next[conv.id] = conv
        }
        set({ conversations: next })
        void saveConversations(Object.values(next))
      } catch {
        // keep cached conversations while offline
      } finally {
        refreshPromise = null
      }
    })()
    return refreshPromise
  },

  async handleReady() {
    const state = get()
    if (!state.ownerId) return
    get().flushOutbox()
    get().syncAll()
    await state.refreshConversations()
    if (get().ownerId !== state.ownerId) return
    get().flushPendingReads()
    const active = get().activeConversationId
    if (active && !get().loadedConversations[active]) {
      void get().loadLatestMessages(active)
    }
  },

  syncAll() {
    if (socket.getStatus() !== 'connected') return
    if (syncInFlight) {
      syncQueued = true
      return
    }
    const state = get()
    const cursors = Object.keys(state.conversations)
      .filter((id) => state.loadedConversations[id])
      .map((id) => {
        const conv = state.conversations[id]
        const msgs = state.messagesByConversation[id] ?? []
        const lastSeq = msgs.length > 0 ? (msgs[msgs.length - 1]?.seq ?? 0) : 0
        return {
          conversationId: id,
          lastSeq,
          lastReadSeq: conv?.lastReadSeq ?? 0,
        }
      })
    if (cursors.length === 0) return
    syncInFlight = true
    const ok = socket.send('sync.request', { cursors })
    if (!ok) syncInFlight = false
  },

  flushOutbox() {
    if (socket.getStatus() !== 'connected') return
    const state = get()
    let changed = false
    const nextOutbox = { ...state.outbox }
    for (const id of state.outboxOrder) {
      const entry = nextOutbox[id]
      if (!entry || entry.status !== 'queued') continue
      const ok = socket.send('message.send', {
        conversationId: entry.conversationId,
        clientMessageId: entry.clientMessageId,
        text: entry.text,
      })
      if (!ok) continue
      const updated: OutboxRecord = {
        ...entry,
        status: 'sending',
        error: undefined,
      }
      nextOutbox[id] = updated
      void saveOutboxRecord(updated)
      startAckTimer(id)
      changed = true
    }
    if (changed) set({ outbox: nextOutbox })
  },

  flushPendingReads() {
    const state = get()
    for (const [conversationId, seq] of Object.entries(state.pendingReads)) {
      if (seq > 0) void sendRead(conversationId, seq)
    }
  },

  setActiveConversation(id) {
    set({ activeConversationId: id })
    if (id) {
      const state = get()
      if (!state.loadedConversations[id]) void state.loadLatestMessages(id)
    }
  },

  setWindowFocused(focused) {
    set({ windowFocused: focused })
    if (focused) {
      const state = get()
      const id = state.activeConversationId
      if (id && state.loadedConversations[id]) state.markRead(id)
    }
  },

  loadLatestMessages(conversationId) {
    const existingPromise = latestPromises.get(conversationId)
    if (existingPromise) return existingPromise
    const promise = (async () => {
      try {
        if (!get().conversations[conversationId]) {
          await get().refreshConversations()
          if (!get().conversations[conversationId]) return
        }
        const res = await apiRequest<{ messages: Message[]; hasMore: boolean }>(
          `/api/conversations/${conversationId}/messages?limit=50`
        )
        const state = get()
        if (!state.ownerId) return
        const existing = state.messagesByConversation[conversationId] ?? []
        const merged = mergeMessages(existing, res.messages)
        set({
          messagesByConversation: {
            ...state.messagesByConversation,
            [conversationId]: merged,
          },
          loadedConversations: {
            ...state.loadedConversations,
            [conversationId]: true,
          },
          hasMoreOlder: { ...state.hasMoreOlder, [conversationId]: res.hasMore },
        })
        void saveMessages(conversationId, merged)
        if (socket.getStatus() === 'connected') get().syncAll()
      } catch {
        // retry on next selection or reconnect
      } finally {
        latestPromises.delete(conversationId)
      }
    })()
    latestPromises.set(conversationId, promise)
    return promise
  },

  async loadOlderMessages(conversationId) {
    const state = get()
    const msgs = state.messagesByConversation[conversationId] ?? []
    if (
      !state.loadedConversations[conversationId] ||
      !state.hasMoreOlder[conversationId] ||
      state.loadingOlder[conversationId] ||
      msgs.length === 0
    ) {
      return
    }
    const oldest = msgs[0]?.seq
    if (oldest === undefined) return
    set({
      loadingOlder: { ...state.loadingOlder, [conversationId]: true },
    })
    try {
      const res = await apiRequest<{ messages: Message[]; hasMore: boolean }>(
        `/api/conversations/${conversationId}/messages?limit=50&before=${oldest}`
      )
      const current = get()
      const merged = mergeMessages(
        current.messagesByConversation[conversationId],
        res.messages
      )
      set({
        messagesByConversation: {
          ...current.messagesByConversation,
          [conversationId]: merged,
        },
        hasMoreOlder: {
          ...current.hasMoreOlder,
          [conversationId]: res.hasMore,
        },
      })
      void saveMessages(conversationId, merged)
    } catch {
      // leave hasMore so the user can retry
    } finally {
      set({
        loadingOlder: {
          ...get().loadingOlder,
          [conversationId]: false,
        },
      })
    }
  },

  markRead(conversationId, upToSeq) {
    const state = get()
    const conv = state.conversations[conversationId]
    if (!conv) return
    const msgs = state.messagesByConversation[conversationId] ?? []
    let target = upToSeq ?? conv.lastReadSeq
    if (upToSeq === undefined) {
      for (const m of msgs) if (m.seq > target) target = m.seq
    }
    if (target <= conv.lastReadSeq && conv.unread === 0) return
    const lastReadSeq = Math.max(conv.lastReadSeq, target)
    const updated = { ...conv, lastReadSeq, unread: 0 }
    const pendingReads = {
      ...state.pendingReads,
      [conversationId]: Math.max(state.pendingReads[conversationId] ?? 0, lastReadSeq),
    }
    set({
      conversations: { ...state.conversations, [conversationId]: updated },
      pendingReads,
    })
    void saveConversations([updated])
    void sendRead(conversationId, lastReadSeq)
  },

  sendMessage(conversationId, text) {
    if (text.trim().length === 0 || text.length > Limits.maxMessageLength) return false
    const state = get()
    if (!state.ownerId || !state.conversations[conversationId]) return false
    if (state.outboxOrder.length >= Limits.maxOutboxEntries) {
      announce('Outbox is full. Delete a failed message before sending.')
      return false
    }
    markPerformance('hci:send:submit')
    const clientMessageId = crypto.randomUUID()
    const createdAt = new Date().toISOString()
    const order = nextOutboxOrder
    nextOutboxOrder += 1
    let entry: OutboxRecord = {
      clientMessageId,
      conversationId,
      text,
      createdAt,
      order,
      status: 'queued',
    }
    const sent =
      socket.getStatus() === 'connected' &&
      socket.send('message.send', { conversationId, clientMessageId, text })
    if (sent) entry = { ...entry, status: 'sending' }
    set({
      outbox: { ...state.outbox, [clientMessageId]: entry },
      outboxOrder: [...state.outboxOrder, clientMessageId],
    })
    void saveOutboxRecord(entry)
    if (sent) startAckTimer(clientMessageId)
    return true
  },

  retryMessage(clientMessageId) {
    const state = get()
    const entry = state.outbox[clientMessageId]
    if (!entry || entry.status !== 'failed') return
    if (entry.retryAt !== undefined && entry.retryAt > Date.now()) return
    const sent =
      socket.getStatus() === 'connected' &&
      socket.send('message.send', {
        conversationId: entry.conversationId,
        clientMessageId,
        text: entry.text,
      })
    const updated: OutboxRecord = {
      ...entry,
      status: sent ? 'sending' : 'queued',
      error: undefined,
      retryAt: undefined,
    }
    set({ outbox: { ...state.outbox, [clientMessageId]: updated } })
    void saveOutboxRecord(updated)
    if (sent) startAckTimer(clientMessageId)
  },

  deleteOutboxMessage(clientMessageId) {
    removeOutboxEntry(clientMessageId)
  },

  async createConversationByEmail(email) {
    const res = await apiRequest<{ conversationId: string }>('/api/conversations', {
      method: 'POST',
      body: { email },
    })
    await get().refreshConversations()
    if (!get().conversations[res.conversationId]) {
      await get().refreshConversations()
    }
    return res.conversationId
  },

  handleStatus(status) {
    const state = get()
    const previous = state.connection
    if (status !== 'connected') {
      let changed = false
      const nextOutbox = { ...state.outbox }
      for (const [id, entry] of Object.entries(state.outbox)) {
        clearAckTimer(id)
        if (entry.status === 'sending') {
          const updated: OutboxRecord = {
            ...entry,
            status: 'queued',
            error: undefined,
          }
          nextOutbox[id] = updated
          void saveOutboxRecord(updated)
          changed = true
        }
      }
      syncInFlight = false
      syncQueued = false
      set({
        connection: status,
        ...(changed ? { outbox: nextOutbox } : {}),
      })
      if (status === 'offline' || status === 'reconnecting') {
        degradedSinceInit = true
      }
      if (status !== previous) {
        if (status === 'offline') {
          announce("You're offline. Messages will send when you reconnect.")
        } else if (status === 'reconnecting' && previous === 'connected') {
          announce('Connection lost. Reconnecting.')
        }
      }
      return
    }
    set({ connection: status })
    syncInFlight = false
    syncQueued = false
    if (degradedSinceInit) {
      degradedSinceInit = false
      announce('Connected.')
    }
  },

  handleFrame(frame) {
    const state = get()
    switch (frame.type) {
      case 'ready': {
        void state.handleReady()
        return
      }
      case 'message.ack': {
        const { clientMessageId, message } = frame.payload
        clearAckTimer(clientMessageId)
        const removed = removeOutboxEntry(clientMessageId)
        const current = get()
        const merged = mergeMessages(
          current.messagesByConversation[message.conversationId],
          [message]
        )
        const conv = current.conversations[message.conversationId]
        let conversations = current.conversations
        if (conv) {
          const updated = withMessage(conv, message)
          conversations = { ...current.conversations, [conv.id]: updated }
          void saveConversations([updated])
        }
        set({
          messagesByConversation: {
            ...current.messagesByConversation,
            [message.conversationId]: merged,
          },
          conversations,
        })
        void saveMessages(message.conversationId, merged)
        if (removed) announce('Message sent.')
        if (!conv) scheduleRefresh()
        return
      }
      case 'message.new': {
        const message = frame.payload.message
        const current = get()
        const existing = current.messagesByConversation[message.conversationId] ?? []
        if (existing.some((m) => m.id === message.id)) return
        const merged = mergeMessages(existing, [message])
        const conv = current.conversations[message.conversationId]
        const viewing =
          current.activeConversationId === message.conversationId &&
          current.windowFocused &&
          document.visibilityState === 'visible'
        let conversations = current.conversations
        let updatedConv: Conversation | undefined
        if (conv) {
          let updated = withMessage(conv, message)
          if (message.senderId !== current.ownerId && !viewing) {
            updated = { ...updated, unread: updated.unread + 1 }
          }
          updatedConv = updated
          conversations = { ...current.conversations, [conv.id]: updated }
        }
        set({
          messagesByConversation: {
            ...current.messagesByConversation,
            [message.conversationId]: merged,
          },
          conversations,
        })
        void saveMessages(message.conversationId, merged)
        if (updatedConv) void saveConversations([updatedConv])
        if (!conv) {
          scheduleRefresh()
          return
        }
        if (message.senderId !== current.ownerId) {
          if (viewing) {
            get().markRead(conv.id, message.seq)
          } else if (document.visibilityState === 'visible') {
            const name = conv.otherUserName ?? 'Someone'
            const preview =
              message.body.length > 120
                ? `${message.body.slice(0, 120)}…`
                : message.body
            announce(`New message from ${name}: ${preview}`)
          }
        }
        return
      }
      case 'message.rejected': {
        const { clientMessageId, message } = frame.payload
        clearAckTimer(clientMessageId)
        const current = get()
        const entry = current.outbox[clientMessageId]
        if (!entry) return
        const updated: OutboxRecord = {
          ...entry,
          status: 'failed',
          error: message,
          retryAt:
            frame.payload.retryAfterMs !== undefined
              ? Date.now() + frame.payload.retryAfterMs
              : undefined,
        }
        set({ outbox: { ...current.outbox, [clientMessageId]: updated } })
        void saveOutboxRecord(updated)
        announce('Message not sent. Retry available.')
        return
      }
      case 'sync.result': {
        syncInFlight = false
        const payload = frame.payload
        if (payload.messages.length > 0 || payload.receipts.length > 0) {
          const current = get()
          const nextMessages = { ...current.messagesByConversation }
          const byConversation = new Map<string, Message[]>()
          for (const message of payload.messages) {
            const list = byConversation.get(message.conversationId) ?? []
            list.push(message)
            byConversation.set(message.conversationId, list)
          }
          const loaded = { ...current.loadedConversations }
          for (const [convId, incoming] of byConversation) {
            nextMessages[convId] = mergeMessages(nextMessages[convId], incoming)
            loaded[convId] = true
          }
          const nextConversations = { ...current.conversations }
          let convChanged = false
          for (const receipt of payload.receipts) {
            const conv = nextConversations[receipt.conversationId]
            if (conv && receipt.lastReadSeq > conv.lastReadSeq) {
              nextConversations[receipt.conversationId] = {
                ...conv,
                lastReadSeq: receipt.lastReadSeq,
              }
              convChanged = true
            }
          }
          set({
            messagesByConversation: nextMessages,
            loadedConversations: loaded,
            conversations: nextConversations,
          })
          for (const convId of byConversation.keys()) {
            const items = nextMessages[convId]
            if (items) void saveMessages(convId, items)
          }
          if (convChanged) void saveConversations(Object.values(nextConversations))
          scheduleRefresh()
        }
        if (payload.hasMore) {
          syncQueued = false
          get().syncAll()
        } else if (syncQueued) {
          syncQueued = false
          get().syncAll()
        }
        return
      }
      case 'heartbeat':
      case 'error':
        return
    }
  },
}))
