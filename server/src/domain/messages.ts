import type { SqlDatabase } from '../db/connection.js'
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
    seq: Number(row.seq),
    body: row.body as string,
    createdAt: row.createdAt as string,
  }
}

export class MessageService {
  constructor(private db: SqlDatabase) {}

  async findByClientMessageId(
    senderId: string,
    clientMessageId: string
  ): Promise<StoredMessage | null> {
    const result = await this.db.query(
      `SELECT id,
              conversation_id AS "conversationId",
              sender_id AS "senderId",
              client_message_id AS "clientMessageId",
              seq,
              body,
              created_at AS "createdAt"
       FROM messages
       WHERE sender_id = $1 AND client_message_id = $2`,
      [senderId, clientMessageId]
    )

    const row = result.rows[0] as RawRow | undefined
    return row ? messageRow(row) : null
  }

  async send(
    conversationId: string,
    senderId: string,
    clientMessageId: string,
    text: string
  ): Promise<{ message: StoredMessage; isDuplicate: boolean }> {
    return transaction(this.db, async (client) => {
      // Serialize requests using the same sender and client message ID.
      await client.query(
        `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`,
        [`${senderId}:${clientMessageId}`]
      )

      // Check whether this message was already accepted.
      const existing = await client.query(
        `SELECT id,
                conversation_id AS "conversationId",
                sender_id AS "senderId",
                client_message_id AS "clientMessageId",
                seq,
                body,
                created_at AS "createdAt"
         FROM messages
         WHERE sender_id = $1 AND client_message_id = $2`,
        [senderId, clientMessageId]
      )

      if (existing.rows[0]) {
        return {
          message: messageRow(existing.rows[0] as RawRow),
          isDuplicate: true,
        }
      }

      // Allocate the next sequence number atomically.
      const sequenceResult = await client.query(
        `UPDATE conversations
         SET next_seq = next_seq + 1
         WHERE id = $1
         RETURNING next_seq - 1 AS seq`,
        [conversationId]
      )

      if (!sequenceResult.rows[0]) {
        throw new Error('Conversation not found.')
      }

      const seq = Number(sequenceResult.rows[0].seq)
      const now = new Date().toISOString()
      const id = randomUUID()

      await client.query(
        `INSERT INTO messages
         (id, conversation_id, sender_id, client_message_id, seq, body, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [id, conversationId, senderId, clientMessageId, seq, text, now]
      )

      return {
        message: {
          id,
          conversationId,
          senderId,
          clientMessageId,
          seq,
          body: text,
          createdAt: now,
        },
        isDuplicate: false,
      }
    })
  }

  async syncPage(
    conversationId: string,
    afterSeq: number,
    limit: number
  ): Promise<{ messages: StoredMessage[]; hasMore: boolean }> {
    const result = await this.db.query(
      `SELECT id,
              conversation_id AS "conversationId",
              sender_id AS "senderId",
              client_message_id AS "clientMessageId",
              seq,
              body,
              created_at AS "createdAt"
       FROM messages
       WHERE conversation_id = $1 AND seq > $2
       ORDER BY seq ASC
       LIMIT $3`,
      [conversationId, afterSeq, limit + 1]
    )

    const hasMore = result.rows.length > limit

    return {
      messages: result.rows
        .slice(0, limit)
        .map((row) => messageRow(row as RawRow)),
      hasMore,
    }
  }

  async listPage(
    conversationId: string,
    beforeSeq: number | null,
    limit: number
  ): Promise<{ messages: StoredMessage[]; hasMore: boolean }> {
    const result = await this.db.query(
      `SELECT id,
              conversation_id AS "conversationId",
              sender_id AS "senderId",
              client_message_id AS "clientMessageId",
              seq,
              body,
              created_at AS "createdAt"
       FROM messages
       WHERE conversation_id = $1
         AND ($2::bigint IS NULL OR seq < $2::bigint)
       ORDER BY seq DESC
       LIMIT $3`,
      [conversationId, beforeSeq, limit + 1]
    )

    const hasMore = result.rows.length > limit

    const messages = result.rows
      .slice(0, limit)
      .map((row) => messageRow(row as RawRow))
      .reverse()

    return { messages, hasMore }
  }
}
