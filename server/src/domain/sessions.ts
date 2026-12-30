
import { randomUUID } from 'node:crypto'
import type { SqlDatabase } from '../db/connection.js'
import { hashToken } from '../lib/token.js'

export interface UserProfile {
  id: string
  email: string
  displayName: string
}

export interface UserRow extends UserProfile {
  passwordHash: string
}

export interface SessionRow {
  id: string
  userId: string
  user: UserProfile
  expiresAt: string
}

type RawRow = Record<string, unknown>

function userRow(row: RawRow | undefined): UserRow | null {
  if (!row) return null

  return {
    id: row.id as string,
    email: row.email as string,
    displayName: row.displayName as string,
    passwordHash: row.passwordHash as string,
  }
}

export class SessionStore {
  constructor(private db: SqlDatabase) {}

  async findUserByEmail(email: string): Promise<UserRow | null> {
    const result = await this.db.query(
      `SELECT id, email,
              display_name AS "displayName",
              password_hash AS "passwordHash"
       FROM users
       WHERE email = $1`,
      [email]
    )

    return userRow(result.rows[0])
  }

  async findUserById(id: string): Promise<UserRow | null> {
    const result = await this.db.query(
      `SELECT id, email,
              display_name AS "displayName",
              password_hash AS "passwordHash"
       FROM users
       WHERE id = $1`,
      [id]
    )

    return userRow(result.rows[0])
  }

  async findSessionByToken(
    token: string,
    now: string
  ): Promise<SessionRow | null> {
    const result = await this.db.query(
      `SELECT s.id AS id,
              s.user_id AS "userId",
              s.expires_at AS "expiresAt",
              u.id AS "uId",
              u.email AS email,
              u.display_name AS "displayName"
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > $2`,
      [hashToken(token), now]
    )

    const row = result.rows[0] as RawRow | undefined

    if (!row) return null

    return {
      id: row.id as string,
      userId: row.userId as string,
      expiresAt: row.expiresAt as string,
      user: {
        id: row.uId as string,
        email: row.email as string,
        displayName: row.displayName as string,
      },
    }
  }

  async createSession(
    userId: string,
    token: string,
    expiresAt: string,
    createdAt: string
  ): Promise<void> {
    const id = randomUUID()

    await this.db.query(
      `INSERT INTO sessions
       (id, user_id, token_hash, expires_at, created_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [id, userId, hashToken(token), expiresAt, createdAt]
    )
  }

  async revokeSession(token: string): Promise<void> {
    await this.db.query(
      'DELETE FROM sessions WHERE token_hash = $1',
      [hashToken(token)]
    )
  }

  async revokeAllSessionsForUser(userId: string): Promise<void> {
    await this.db.query(
      'DELETE FROM sessions WHERE user_id = $1',
      [userId]
    )
  }

  async expireSessions(now: string): Promise<void> {
    await this.db.query(
      'DELETE FROM sessions WHERE expires_at <= $1',
      [now]
    )
  }

  async updateDisplayName(
    userId: string,
    displayName: string
  ): Promise<void> {
    await this.db.query(
      'UPDATE users SET display_name = $1 WHERE id = $2',
      [displayName, userId]
    )
  }
}
