
import { randomUUID } from 'node:crypto'
import type { SqlDatabase } from '../db/connection.js'
import { transaction } from '../db/connection.js'

export interface EmailCodeRow {
  id: string
  codeHash: string
  attempts: number
}

export class AuthCodeService {
  constructor(private db: SqlDatabase) {}

  async replaceActive(
    userId: string,
    codeHash: string,
    createdAt: string,
    expiresAt: string
  ): Promise<void> {
    await transaction(this.db, async (client) => {
      await client.query(
        `DELETE FROM email_codes
         WHERE expires_at <= $1 OR consumed_at IS NOT NULL`,
        [createdAt]
      )

      await client.query(
        'DELETE FROM email_codes WHERE user_id = $1',
        [userId]
      )

      await client.query(
        `INSERT INTO email_codes
         (id, user_id, code_hash, expires_at, consumed_at, attempts, created_at)
         VALUES ($1, $2, $3, $4, NULL, 0, $5)`,
        [randomUUID(), userId, codeHash, expiresAt, createdAt]
      )
    })
  }

  async findActive(
    userId: string,
    now: string
  ): Promise<EmailCodeRow | null> {
    const result = await this.db.query(
      `SELECT id, code_hash AS "codeHash", attempts
       FROM email_codes
       WHERE user_id = $1
         AND consumed_at IS NULL
         AND expires_at > $2
       ORDER BY created_at DESC
       LIMIT 1`,
      [userId, now]
    )

    const row = result.rows[0]

    if (!row) return null

    return {
      id: row.id as string,
      codeHash: row.codeHash as string,
      attempts: Number(row.attempts) || 0,
    }
  }

  async recordFailure(id: string): Promise<void> {
    await this.db.query(
      'UPDATE email_codes SET attempts = attempts + 1 WHERE id = $1',
      [id]
    )
  }

  async consume(id: string, now: string): Promise<void> {
    await this.db.query(
      'UPDATE email_codes SET consumed_at = $1 WHERE id = $2',
      [now, id]
    )
  }

  async cleanup(now: string): Promise<void> {
    await this.db.query(
      `DELETE FROM email_codes
       WHERE expires_at <= $1 OR consumed_at IS NOT NULL`,
      [now]
    )
  }
}
