import type { DatabaseSync } from 'node:sqlite';
export interface UserProfile {
    id: string;
    email: string;
    displayName: string;
}
export interface UserRow extends UserProfile {
    passwordHash: string;
}
export interface SessionRow {
    id: string;
    userId: string;
    user: UserProfile;
    expiresAt: string;
}
export declare class SessionStore {
    private db;
    private readonly stmtUserByEmail;
    private readonly stmtUserById;
    private readonly stmtFindSession;
    private readonly stmtInsertSession;
    private readonly stmtDeleteSession;
    private readonly stmtDeleteSessionsForUser;
    private readonly stmtDeleteExpired;
    private readonly stmtUpdateDisplayName;
    constructor(db: DatabaseSync);
    findUserByEmail(email: string): UserRow | null;
    findUserById(id: string): UserRow | null;
    findSessionByToken(token: string, now: string): SessionRow | null;
    createSession(userId: string, token: string, expiresAt: string, createdAt: string): void;
    revokeSession(token: string): void;
    revokeAllSessionsForUser(userId: string): void;
    expireSessions(now: string): void;
    updateDisplayName(userId: string, displayName: string): void;
}
