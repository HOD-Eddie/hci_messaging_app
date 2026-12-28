import { randomUUID } from 'node:crypto';
import { transaction } from '../db/connection.js';
export class AuthCodeService {
    db;
    stmtDeleteForUser;
    stmtInsert;
    stmtFindActive;
    stmtIncrementAttempts;
    stmtConsume;
    stmtDeleteOld;
    constructor(db) {
        this.db = db;
        this.stmtDeleteForUser = this.db.prepare('DELETE FROM email_codes WHERE user_id = ?');
        this.stmtInsert = this.db.prepare(`INSERT INTO email_codes
              (id, user_id, code_hash, expires_at, consumed_at, attempts, created_at)
       VALUES (?, ?, ?, ?, NULL, 0, ?)`);
        this.stmtFindActive = this.db.prepare(`SELECT id, code_hash AS codeHash, attempts
       FROM email_codes
       WHERE user_id = ? AND consumed_at IS NULL AND expires_at > ?
       ORDER BY created_at DESC
       LIMIT 1`);
        this.stmtIncrementAttempts = this.db.prepare('UPDATE email_codes SET attempts = attempts + 1 WHERE id = ?');
        this.stmtConsume = this.db.prepare('UPDATE email_codes SET consumed_at = ? WHERE id = ?');
        this.stmtDeleteOld = this.db.prepare('DELETE FROM email_codes WHERE expires_at <= ? OR consumed_at IS NOT NULL');
    }
    replaceActive(userId, codeHash, createdAt, expiresAt) {
        this.stmtDeleteOld.run(createdAt);
        transaction(this.db, () => {
            this.stmtDeleteForUser.run(userId);
            this.stmtInsert.run(randomUUID(), userId, codeHash, expiresAt, createdAt);
        });
    }
    findActive(userId, now) {
        const row = this.stmtFindActive.get(userId, now);
        if (!row)
            return null;
        return {
            id: row.id,
            codeHash: row.codeHash,
            attempts: Number(row.attempts) || 0,
        };
    }
    recordFailure(id) {
        this.stmtIncrementAttempts.run(id);
    }
    consume(id, now) {
        this.stmtConsume.run(now, id);
    }
    cleanup(now) {
        this.stmtDeleteOld.run(now);
    }
}
