import type { DatabaseSync, StatementSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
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
  private readonly stmtUserByEmail: StatementSync
  private readonly stmtUserById: StatementSync
  private readonly stmtFindSession: StatementSync
  private readonly stmtInsertSession: StatementSync
  private readonly stmtDeleteSession: StatementSync
  private readonly stmtDeleteSessionsForUser: StatementSync
  private readonly stmtDeleteExpired: StatementSync
  private readonly stmtUpdateDisplayName: StatementSync

  constructor(private db: DatabaseSync) {
    this.stmtUserByEmail = this.db.prepare(
      'SELECT id, email, display_name AS displayName, password_hash AS passwordHash FROM users WHERE email = ?'
    )
    this.stmtUserById = this.db.prepare(
      'SELECT id, email, display_name AS displayName, password_hash AS passwordHash FROM users WHERE id = ?'
    )
    this.stmtFindSession = this.db.prepare(
      `SELECT s.id AS id, s.user_id AS userId, s.expires_at AS expiresAt,
              u.id AS uId, u.email AS email, u.display_name AS displayName
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`
    )
    this.stmtInsertSession = this.db.prepare(
      'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)'
    )
    this.stmtDeleteSession = this.db.prepare(
      'DELETE FROM sessions WHERE token_hash = ?'
    )
    this.stmtDeleteSessionsForUser = this.db.prepare(
      'DELETE FROM sessions WHERE user_id = ?'
    )
    this.stmtDeleteExpired = this.db.prepare(
      'DELETE FROM sessions WHERE expires_at <= ?'
    )
    this.stmtUpdateDisplayName = this.db.prepare(
      'UPDATE users SET display_name = ? WHERE id = ?'
    )
  }

  findUserByEmail(email: string): UserRow | null {
    return userRow(this.stmtUserByEmail.get(email))
  }

  findUserById(id: string): UserRow | null {
    return userRow(this.stmtUserById.get(id))
  }

  findSessionByToken(token: string, now: string): SessionRow | null {
    const row = this.stmtFindSession.get(hashToken(token), now) as
      | RawRow
      | undefined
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

  createSession(
    userId: string,
    token: string,
    expiresAt: string,
    createdAt: string
  ): void {
    const id = randomUUID()
    this.stmtInsertSession.run(
      id,
      userId,
      hashToken(token),
      expiresAt,
      createdAt
    )
  }

  revokeSession(token: string): void {
    this.stmtDeleteSession.run(hashToken(token))
  }

  revokeAllSessionsForUser(userId: string): void {
    this.stmtDeleteSessionsForUser.run(userId)
  }

  expireSessions(now: string): void {
    this.stmtDeleteExpired.run(now)
  }

  updateDisplayName(userId: string, displayName: string): void {
    this.stmtUpdateDisplayName.run(displayName, userId)
  }
}
