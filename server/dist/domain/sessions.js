import { randomUUID } from 'node:crypto';
import { hashToken } from '../lib/token.js';
function userRow(row) {
    if (!row)
        return null;
    return {
        id: row.id,
        email: row.email,
        displayName: row.displayName,
        passwordHash: row.passwordHash,
    };
}
export class SessionStore {
    db;
    stmtUserByEmail;
    stmtUserById;
    stmtFindSession;
    stmtInsertSession;
    stmtDeleteSession;
    stmtDeleteSessionsForUser;
    stmtDeleteExpired;
    stmtUpdateDisplayName;
    constructor(db) {
        this.db = db;
        this.stmtUserByEmail = this.db.prepare('SELECT id, email, display_name AS displayName, password_hash AS passwordHash FROM users WHERE email = ?');
        this.stmtUserById = this.db.prepare('SELECT id, email, display_name AS displayName, password_hash AS passwordHash FROM users WHERE id = ?');
        this.stmtFindSession = this.db.prepare(`SELECT s.id AS id, s.user_id AS userId, s.expires_at AS expiresAt,
              u.id AS uId, u.email AS email, u.display_name AS displayName
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`);
        this.stmtInsertSession = this.db.prepare('INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)');
        this.stmtDeleteSession = this.db.prepare('DELETE FROM sessions WHERE token_hash = ?');
        this.stmtDeleteSessionsForUser = this.db.prepare('DELETE FROM sessions WHERE user_id = ?');
        this.stmtDeleteExpired = this.db.prepare('DELETE FROM sessions WHERE expires_at <= ?');
        this.stmtUpdateDisplayName = this.db.prepare('UPDATE users SET display_name = ? WHERE id = ?');
    }
    findUserByEmail(email) {
        return userRow(this.stmtUserByEmail.get(email));
    }
    findUserById(id) {
        return userRow(this.stmtUserById.get(id));
    }
    findSessionByToken(token, now) {
        const row = this.stmtFindSession.get(hashToken(token), now);
        if (!row)
            return null;
        return {
            id: row.id,
            userId: row.userId,
            expiresAt: row.expiresAt,
            user: {
                id: row.uId,
                email: row.email,
                displayName: row.displayName,
            },
        };
    }
    createSession(userId, token, expiresAt, createdAt) {
        const id = randomUUID();
        this.stmtInsertSession.run(id, userId, hashToken(token), expiresAt, createdAt);
    }
    revokeSession(token) {
        this.stmtDeleteSession.run(hashToken(token));
    }
    revokeAllSessionsForUser(userId) {
        this.stmtDeleteSessionsForUser.run(userId);
    }
    expireSessions(now) {
        this.stmtDeleteExpired.run(now);
    }
    updateDisplayName(userId, displayName) {
        this.stmtUpdateDisplayName.run(displayName, userId);
    }
}
