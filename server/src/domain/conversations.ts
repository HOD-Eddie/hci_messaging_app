import type { DatabaseSync, StatementSync } from 'node:sqlite'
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
  private readonly stmtMembership: StatementSync
  private readonly stmtDmPair: StatementSync
  private readonly stmtInsertConversation: StatementSync
  private readonly stmtInsertMember: StatementSync
  private readonly stmtInsertDmPair: StatementSync
  private readonly stmtList: StatementSync
  private readonly stmtMembers: StatementSync
  private readonly stmtMarkRead: StatementSync

  constructor(private db: DatabaseSync) {
    this.stmtMembership = this.db.prepare(
      'SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?'
    )
    this.stmtDmPair = this.db.prepare(
      `SELECT conversation_id AS conversationId FROM dm_pairs
       WHERE (user_low_id = ? AND user_high_id = ?)
          OR (user_low_id = ? AND user_high_id = ?)`
    )
    this.stmtInsertConversation = this.db.prepare(
      'INSERT INTO conversations (id, kind, created_at) VALUES (?, ?, ?)'
    )
    this.stmtInsertMember = this.db.prepare(
      'INSERT INTO conversation_members (conversation_id, user_id, joined_at) VALUES (?, ?, ?)'
    )
    this.stmtInsertDmPair = this.db.prepare(
      'INSERT INTO dm_pairs (user_low_id, user_high_id, conversation_id) VALUES (?, ?, ?)'
    )
    this.stmtList = this.db.prepare(
      `SELECT c.id, c.kind, c.created_at AS createdAt,
              cm.last_read_seq AS lastReadSeq,
              (SELECT u.id FROM conversation_members m
               JOIN users u ON u.id = m.user_id
               WHERE m.conversation_id = c.id AND m.user_id != cm.user_id
               LIMIT 1) AS otherUserId,
              (SELECT u.display_name FROM conversation_members m
               JOIN users u ON u.id = m.user_id
               WHERE m.conversation_id = c.id AND m.user_id != cm.user_id
               LIMIT 1) AS otherUserName,
              (SELECT m.body FROM messages m
               WHERE m.conversation_id = c.id ORDER BY seq DESC LIMIT 1) AS lastBody,
              (SELECT m.created_at FROM messages m
               WHERE m.conversation_id = c.id ORDER BY seq DESC LIMIT 1) AS lastAt,
              (SELECT COUNT(*) FROM messages m
               WHERE m.conversation_id = c.id
                 AND m.sender_id != cm.user_id
                 AND m.seq > cm.last_read_seq) AS unread
       FROM conversation_members cm
       JOIN conversations c ON c.id = cm.conversation_id
       WHERE cm.user_id = ?
       ORDER BY COALESCE(
         (SELECT MAX(m.created_at) FROM messages m WHERE m.conversation_id = c.id),
         c.created_at
       ) DESC, c.created_at DESC`
    )
    this.stmtMembers = this.db.prepare(
      'SELECT user_id AS userId FROM conversation_members WHERE conversation_id = ?'
    )
    this.stmtMarkRead = this.db.prepare(
      `UPDATE conversation_members
       SET last_read_seq = MAX(
         last_read_seq,
         MIN(?, MAX(0, (SELECT next_seq - 1 FROM conversations WHERE id = ?)))
       )
       WHERE conversation_id = ? AND user_id = ?
       RETURNING last_read_seq AS lastReadSeq`
    )
  }

  isMember(conversationId: string, userId: string): boolean {
    return !!this.stmtMembership.get(conversationId, userId)
  }

  findDmPair(userA: string, userB: string): string | null {
    const low = userA < userB ? userA : userB
    const high = userA < userB ? userB : userA
    const row = this.stmtDmPair.get(low, high, low, high) as
      | { conversationId: string }
      | undefined
    return (row?.conversationId as string | undefined) ?? null
  }

  createDm(userA: string, userB: string): string {
    const existing = this.findDmPair(userA, userB)
    if (existing) return existing

    const now = new Date().toISOString()
    const id = randomUUID()
    transaction(this.db, () => {
      this.stmtInsertConversation.run(id, 'dm', now)
      this.stmtInsertMember.run(id, userA, now)
      this.stmtInsertMember.run(id, userB, now)
      const low = userA < userB ? userA : userB
      const high = userA < userB ? userB : userA
      this.stmtInsertDmPair.run(low, high, id)
    })
    return id
  }

  listForUser(userId: string): ConversationWithPreview[] {
    return this.stmtList
      .all(userId)
      .map((row) => conversationRow(row as RawRow))
  }

  markRead(conversationId: string, userId: string, upToSeq: number): number {
    const row = this.stmtMarkRead.get(
      upToSeq,
      conversationId,
      conversationId,
      userId
    ) as { lastReadSeq: number } | undefined
    return Number(row?.lastReadSeq) || 0
  }

  memberUserIds(conversationId: string): string[] {
    return (
      this.stmtMembers.all(conversationId) as Array<{ userId: string }>
    ).map((row) => row.userId)
  }
}
