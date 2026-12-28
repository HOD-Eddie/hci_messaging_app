import type { DatabaseSync, StatementSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { transaction } from '../db/connection.js'

export interface StoredMessage {
  id: string
  conversationId: string
  senderId: string
  clientMessageId: string
  seq: number
  body: string
  createdAt: string
}

type RawRow = Record<string, unknown>

function messageRow(row: RawRow): StoredMessage {
  return {
    id: row.id as string,
    conversationId: row.conversationId as string,
    senderId: row.senderId as string,
    clientMessageId: row.clientMessageId as string,
    seq: row.seq as number,
    body: row.body as string,
    createdAt: row.createdAt as string,
  }
}

export class MessageService {
  private readonly stmtFindByClientMessageId: StatementSync
  private readonly stmtConversationSeq: StatementSync
  private readonly stmtInsertMessage: StatementSync
  private readonly stmtSyncPage: StatementSync
  private readonly stmtListPage: StatementSync

  constructor(private db: DatabaseSync) {
    this.stmtFindByClientMessageId = this.db.prepare(
      `SELECT id, conversation_id AS conversationId, sender_id AS senderId,
              client_message_id AS clientMessageId, seq, body, created_at AS createdAt
       FROM messages
       WHERE sender_id = ? AND client_message_id = ?`
    )
    this.stmtConversationSeq = this.db.prepare(
      'UPDATE conversations SET next_seq = next_seq + 1 WHERE id = ? RETURNING next_seq'
    )
    this.stmtInsertMessage = this.db.prepare(
      `INSERT INTO messages
              (id, conversation_id, sender_id, client_message_id, seq, body, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    this.stmtSyncPage = this.db.prepare(
      `SELECT id, conversation_id AS conversationId, sender_id AS senderId,
              client_message_id AS clientMessageId, seq, body, created_at AS createdAt
       FROM messages
       WHERE conversation_id = ? AND seq > ?
       ORDER BY seq ASC
       LIMIT ?`
    )
    this.stmtListPage = this.db.prepare(
      `SELECT id, conversation_id AS conversationId, sender_id AS senderId,
              client_message_id AS clientMessageId, seq, body, created_at AS createdAt
       FROM messages
       WHERE conversation_id = ? AND seq < ?
       ORDER BY seq DESC
       LIMIT ?`
    )
  }

  findByClientMessageId(
    senderId: string,
    clientMessageId: string
  ): StoredMessage | null {
    const row = this.stmtFindByClientMessageId.get(
      senderId,
      clientMessageId
    ) as RawRow | undefined
    return row ? messageRow(row) : null
  }

  send(
    conversationId: string,
    senderId: string,
    clientMessageId: string,
    text: string
  ): { message: StoredMessage; isDuplicate: boolean } {
    const existing = this.findByClientMessageId(senderId, clientMessageId)
    if (existing) return { message: existing, isDuplicate: true }

    const commit = () =>
      transaction(this.db, () => {
        const row = this.stmtConversationSeq.get(conversationId) as RawRow | undefined
        const seq = Number((row?.next_seq as number) - 1)
        const now = new Date().toISOString()
        const id = randomUUID()
        this.stmtInsertMessage.run(
          id,
          conversationId,
          senderId,
          clientMessageId,
          seq,
          text,
          now
        )
        return {
          id,
          conversationId,
          senderId,
          clientMessageId,
          seq,
          body: text,
          createdAt: now,
        }
      })

    return { message: commit(), isDuplicate: false }
  }

  syncPage(
    conversationId: string,
    afterSeq: number,
    limit: number
  ): { messages: StoredMessage[]; hasMore: boolean } {
    const rows = this.stmtSyncPage.all(
      conversationId,
      afterSeq,
      limit + 1
    ) as RawRow[]
    const hasMore = rows.length > limit
    return { messages: rows.slice(0, limit).map(messageRow), hasMore }
  }

  listPage(
    conversationId: string,
    beforeSeq: number | null,
    limit: number
  ): { messages: StoredMessage[]; hasMore: boolean } {
    const bound = beforeSeq ?? Number.MAX_SAFE_INTEGER
    const rows = this.stmtListPage.all(
      conversationId,
      bound,
      limit + 1
    ) as RawRow[]
    const hasMore = rows.length > limit
    const messages = rows
      .slice(0, limit)
      .map(messageRow)
      .reverse()
    return { messages, hasMore }
  }
}
