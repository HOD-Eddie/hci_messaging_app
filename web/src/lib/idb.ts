import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Conversation, Message } from './types'

export type OutboxStatus = 'queued' | 'sending' | 'failed'

export interface OutboxRecord {
  clientMessageId: string
  conversationId: string
  text: string
  createdAt: string
  order: number
  status: OutboxStatus
  error?: string
  /** Earliest time a rate-limited send may be retried (epoch ms). */
  retryAt?: number
}

interface StoredMessages {
  conversationId: string
  items: Message[]
}

interface ChatDB extends DBSchema {
  outbox: { key: string; value: OutboxRecord }
  conversations: { key: string; value: Conversation }
  messages: { key: string; value: StoredMessages }
  meta: { key: string; value: { key: string; value: string } }
}

let dbPromise: Promise<IDBPDatabase<ChatDB>> | null = null

function getDb(): Promise<IDBPDatabase<ChatDB>> {
  if (!dbPromise) {
    dbPromise = openDB<ChatDB>('hci-messenger-local', 1, {
      upgrade(db) {
        db.createObjectStore('outbox', { keyPath: 'clientMessageId' })
        db.createObjectStore('conversations', { keyPath: 'id' })
        db.createObjectStore('messages', { keyPath: 'conversationId' })
        db.createObjectStore('meta', { keyPath: 'key' })
      },
    })
  }
  return dbPromise
}

export interface LocalState {
  ownerId: string | null
  outbox: OutboxRecord[]
  conversations: Conversation[]
  messages: Record<string, Message[]>
}

export async function loadLocalState(userId: string): Promise<LocalState> {
  try {
    const db = await getDb()
    const owner = await db.get('meta', 'ownerId')
    if (owner && owner.value !== userId) {
      await clearAllLocal()
    }
    if (!owner || owner.value !== userId) {
      await db.put('meta', { key: 'ownerId', value: userId })
    }
    const [outbox, conversations, messageRows] = await Promise.all([
      db.getAll('outbox'),
      db.getAll('conversations'),
      db.getAll('messages'),
    ])
    const messages: Record<string, Message[]> = {}
    for (const row of messageRows) messages[row.conversationId] = row.items
    return { ownerId: userId, outbox, conversations, messages }
  } catch {
    return { ownerId: userId, outbox: [], conversations: [], messages: {} }
  }
}

export async function clearAllLocal(): Promise<void> {
  try {
    const db = await getDb()
    const tx = db.transaction(
      ['outbox', 'conversations', 'messages', 'meta'],
      'readwrite'
    )
    await Promise.all([
      tx.objectStore('outbox').clear(),
      tx.objectStore('conversations').clear(),
      tx.objectStore('messages').clear(),
      tx.objectStore('meta').clear(),
      tx.done,
    ])
  } catch {
    // local persistence unavailable
  }
}

export async function saveOutboxRecord(record: OutboxRecord): Promise<void> {
  try {
    const db = await getDb()
    await db.put('outbox', record)
  } catch {
    // ignore persistence failure
  }
}

export async function deleteOutboxRecord(clientMessageId: string): Promise<void> {
  try {
    const db = await getDb()
    await db.delete('outbox', clientMessageId)
  } catch {
    // ignore persistence failure
  }
}

export async function saveConversations(
  conversations: Conversation[]
): Promise<void> {
  try {
    const db = await getDb()
    const tx = db.transaction('conversations', 'readwrite')
    await Promise.all([
      ...conversations.map((c) => tx.store.put(c)),
      tx.done,
    ])
  } catch {
    // ignore persistence failure
  }
}

export async function saveMessages(
  conversationId: string,
  items: Message[]
): Promise<void> {
  try {
    const db = await getDb()
    await db.put('messages', { conversationId, items })
  } catch {
    // ignore persistence failure
  }
}
