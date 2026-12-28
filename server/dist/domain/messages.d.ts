import type { DatabaseSync } from 'node:sqlite';
export interface StoredMessage {
    id: string;
    conversationId: string;
    senderId: string;
    clientMessageId: string;
    seq: number;
    body: string;
    createdAt: string;
}
export declare class MessageService {
    private db;
    private readonly stmtFindByClientMessageId;
    private readonly stmtConversationSeq;
    private readonly stmtInsertMessage;
    private readonly stmtSyncPage;
    private readonly stmtListPage;
    constructor(db: DatabaseSync);
    findByClientMessageId(senderId: string, clientMessageId: string): StoredMessage | null;
    send(conversationId: string, senderId: string, clientMessageId: string, text: string): {
        message: StoredMessage;
        isDuplicate: boolean;
    };
    syncPage(conversationId: string, afterSeq: number, limit: number): {
        messages: StoredMessage[];
        hasMore: boolean;
    };
    listPage(conversationId: string, beforeSeq: number | null, limit: number): {
        messages: StoredMessage[];
        hasMore: boolean;
    };
}
