import type { DatabaseSync } from 'node:sqlite';
export interface ConversationRow {
    id: string;
    kind: string;
    createdAt: string;
}
export interface ConversationWithPreview extends ConversationRow {
    lastReadSeq: number;
    otherUserId: string | null;
    otherUserName: string | null;
    lastBody: string | null;
    lastAt: string | null;
    unread: number;
}
export declare class ConversationService {
    private db;
    private readonly stmtMembership;
    private readonly stmtDmPair;
    private readonly stmtInsertConversation;
    private readonly stmtInsertMember;
    private readonly stmtInsertDmPair;
    private readonly stmtList;
    private readonly stmtMembers;
    private readonly stmtMarkRead;
    constructor(db: DatabaseSync);
    isMember(conversationId: string, userId: string): boolean;
    findDmPair(userA: string, userB: string): string | null;
    createDm(userA: string, userB: string): string;
    listForUser(userId: string): ConversationWithPreview[];
    markRead(conversationId: string, userId: string, upToSeq: number): number;
    memberUserIds(conversationId: string): string[];
}
