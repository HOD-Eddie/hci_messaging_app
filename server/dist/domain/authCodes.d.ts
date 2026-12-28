import type { DatabaseSync } from 'node:sqlite';
export interface EmailCodeRow {
    id: string;
    codeHash: string;
    attempts: number;
}
export declare class AuthCodeService {
    private db;
    private readonly stmtDeleteForUser;
    private readonly stmtInsert;
    private readonly stmtFindActive;
    private readonly stmtIncrementAttempts;
    private readonly stmtConsume;
    private readonly stmtDeleteOld;
    constructor(db: DatabaseSync);
    replaceActive(userId: string, codeHash: string, createdAt: string, expiresAt: string): void;
    findActive(userId: string, now: string): EmailCodeRow | null;
    recordFailure(id: string): void;
    consume(id: string, now: string): void;
    cleanup(now: string): void;
}
