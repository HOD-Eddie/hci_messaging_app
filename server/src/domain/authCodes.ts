import type { DatabaseSync, StatementSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { transaction } from '../db/connection.js'

export interface EmailCodeRow {
  id: string
  codeHash: string
  attempts: number
}

export class AuthCodeService {
  private readonly stmtDeleteForUser: StatementSync
  private readonly stmtInsert: StatementSync
  private readonly stmtFindActive: StatementSync
  private readonly stmtIncrementAttempts: StatementSync
  private readonly stmtConsume: StatementSync
  private readonly stmtDeleteOld: StatementSync

  constructor(private db: DatabaseSync) {
    this.stmtDeleteForUser = this.db.prepare(
      'DELETE FROM email_codes WHERE user_id = ?'
    )
    this.stmtInsert = this.db.prepare(
      `INSERT INTO email_codes
              (id, user_id, code_hash, expires_at, consumed_at, attempts, created_at)
       VALUES (?, ?, ?, ?, NULL, 0, ?)`
    )
    this.stmtFindActive = this.db.prepare(
      `SELECT id, code_hash AS codeHash, attempts
       FROM email_codes
       WHERE user_id = ? AND consumed_at IS NULL AND expires_at > ?
       ORDER BY created_at DESC
       LIMIT 1`
    )
    this.stmtIncrementAttempts = this.db.prepare(
      'UPDATE email_codes SET attempts = attempts + 1 WHERE id = ?'
    )
    this.stmtConsume = this.db.prepare(
      'UPDATE email_codes SET consumed_at = ? WHERE id = ?'
    )
    this.stmtDeleteOld = this.db.prepare(
      'DELETE FROM email_codes WHERE expires_at <= ? OR consumed_at IS NOT NULL'
    )
  }

  replaceActive(
    userId: string,
    codeHash: string,
    createdAt: string,
    expiresAt: string
  ): void {
    this.stmtDeleteOld.run(createdAt)
    transaction(this.db, () => {
      this.stmtDeleteForUser.run(userId)
      this.stmtInsert.run(randomUUID(), userId, codeHash, expiresAt, createdAt)
    })
  }

  findActive(userId: string, now: string): EmailCodeRow | null {
    const row = this.stmtFindActive.get(userId, now) as
      | { id: string; codeHash: string; attempts: number }
      | undefined
    if (!row) return null
    return {
      id: row.id,
      codeHash: row.codeHash,
      attempts: Number(row.attempts) || 0,
    }
  }

  recordFailure(id: string): void {
    this.stmtIncrementAttempts.run(id)
  }

  consume(id: string, now: string): void {
    this.stmtConsume.run(now, id)
  }

  cleanup(now: string): void {
    this.stmtDeleteOld.run(now)
  }
}
