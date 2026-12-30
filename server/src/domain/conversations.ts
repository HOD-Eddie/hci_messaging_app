
import type { SqlDatabase } from '../db/connection.js'
import { randomUUID } from 'node:crypto'
import { transaction } from '../db/connection.js'

export interface ConversationRow {
  id: string
  kind: string
  createdAt: string
}

export interface ConversationWithPreview extends ConversationRow {
  lastReadSeq: number
  otherUserId: string | null
  otherUserName: string | null
  lastBody: string | null
  lastAt: string | null
  unread: number
}

type RawRow = Record<string, unknown>

function conversationRow(row: RawRow): ConversationWithPreview {
  return {
    id: row.id as string,
    kind: row.kind as string,
    createdAt: row.createdAt as string,
    lastReadSeq: Number(row.lastReadSeq) || 0,
    otherUserId: (row.otherUserId as string) ?? null,
    otherUserName: (row.otherUserName as string) ?? null,
    lastBody: (row.lastBody as string) ?? null,
    lastAt: (row.lastAt as string) ?? null,
    unread: Number(row.unread) || 0,
  }
}

export class ConversationService {
  constructor(private db: SqlDatabase) {}

  async isMember(
    conversationId: string,
    userId: string
  ): Promise<boolean> {
    const result = await this.db.query(
      `SELECT 1 FROM conversation_members
       WHERE conversation_id = $1 AND user_id = $2`,
      [conversationId, userId]
    )

    return result.rowCount !== null && result.rowCount > 0
  }

  async findDmPair(userA: string, userB: string): Promise<string | null> {
    const low = userA < userB ? userA : userB
    const high = userA < userB ? userB : userA

    const result = await this.db.query(
      `SELECT conversation_id AS "conversationId"
       FROM dm_pairs
       WHERE user_low_id = $1 AND user_high_id = $2`,
      [low, high]
    )

    return (result.rows[0]?.conversationId as string | undefined) ?? null
  }

  async createDm(userA: string, userB: string): Promise<string> {
    const low = userA < userB ? userA : userB
    const high = userA < userB ? userB : userA

    return transaction(this.db, async (client) => {
      await client.query(
        `SELECT pg_advisory_xact_lock(
          hashtextextended($1, 0)
        )`,
        [`${low}:${high}`]
      )

      const existing = await client.query(
        `SELECT conversation_id AS "conversationId"
         FROM dm_pairs
         WHERE user_low_id = $1 AND user_high_id = $2`,
        [low, high]
      )

      if (existing.rows[0]) {
        return existing.rows[0].conversationId as string
      }

      const now = new Date().toISOString()
      const id = randomUUID()

      await client.query(
        `INSERT INTO conversations (id, kind, created_at)
         VALUES ($1, $2, $3)`,
        [id, 'dm', now]
      )

      await client.query(
        `INSERT INTO conversation_members
         (conversation_id, user_id, joined_at)
         VALUES ($1, $2, $3), ($1, $4, $3)`,
        [id, userA, now, userB]
      )

      await client.query(
        `INSERT INTO dm_pairs
         (user_low_id, user_high_id, conversation_id)
         VALUES ($1, $2, $3)`,
        [low, high, id]
      )

      return id
    })
  }

  async listForUser(
    userId: string
  ): Promise<ConversationWithPreview[]> {
    const result = await this.db.query(
      `SELECT c.id,
              c.kind,
              c.created_at AS "createdAt",
              cm.last_read_seq AS "lastReadSeq",

              (SELECT u.id
               FROM conversation_members m
               JOIN users u ON u.id = m.user_id
               WHERE m.conversation_id = c.id
                 AND m.user_id != cm.user_id
               LIMIT 1) AS "otherUserId",

              (SELECT u.display_name
               FROM conversation_members m
               JOIN users u ON u.id = m.user_id
               WHERE m.conversation_id = c.id
                 AND m.user_id != cm.user_id
               LIMIT 1) AS "otherUserName",

              (SELECT m.body
               FROM messages m
               WHERE m.conversation_id = c.id
               ORDER BY m.seq DESC
               LIMIT 1) AS "lastBody",

              (SELECT m.created_at
               FROM messages m
               WHERE m.conversation_id = c.id
               ORDER BY m.seq DESC
               LIMIT 1) AS "lastAt",

              (SELECT COUNT(*)
               FROM messages m
               WHERE m.conversation_id = c.id
                 AND m.sender_id != cm.user_id
                 AND m.seq > cm.last_read_seq) AS unread

       FROM conversation_members cm
       JOIN conversations c ON c.id = cm.conversation_id
       WHERE cm.user_id = $1

       ORDER BY COALESCE(
         (SELECT MAX(m.created_at)
          FROM messages m
          WHERE m.conversation_id = c.id),
         c.created_at
       ) DESC, c.created_at DESC`,
      [userId]
    )

    return result.rows.map((row) => conversationRow(row as RawRow))
  }

  async markRead(
    conversationId: string,
    userId: string,
    upToSeq: number
  ): Promise<number> {
    const result = await this.db.query(
      `UPDATE conversation_members
       SET last_read_seq = GREATEST(
         last_read_seq,
         LEAST(
           $1,
           GREATEST(
             0,
             (SELECT next_seq - 1
              FROM conversations
              WHERE id = $2)
           )
         )
       )
       WHERE conversation_id = $2 AND user_id = $3
       RETURNING last_read_seq AS "lastReadSeq"`,
      [upToSeq, conversationId, userId]
    )

    return Number(result.rows[0]?.lastReadSeq) || 0
  }

  async memberUserIds(conversationId: string): Promise<string[]> {
    const result = await this.db.query(
      `SELECT user_id AS "userId"
       FROM conversation_members
       WHERE conversation_id = $1`,
      [conversationId]
    )

    return result.rows.map((row) => row.userId as string)
  }
}
