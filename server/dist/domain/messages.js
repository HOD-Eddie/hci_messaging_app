import { randomUUID } from 'node:crypto';
import { transaction } from '../db/connection.js';
function messageRow(row) {
    return {
        id: row.id,
        conversationId: row.conversationId,
        senderId: row.senderId,
        clientMessageId: row.clientMessageId,
        seq: row.seq,
        body: row.body,
        createdAt: row.createdAt,
    };
}
export class MessageService {
    db;
    stmtFindByClientMessageId;
    stmtConversationSeq;
    stmtInsertMessage;
    stmtSyncPage;
    stmtListPage;
    constructor(db) {
        this.db = db;
        this.stmtFindByClientMessageId = this.db.prepare(`SELECT id, conversation_id AS conversationId, sender_id AS senderId,
              client_message_id AS clientMessageId, seq, body, created_at AS createdAt
       FROM messages
       WHERE sender_id = ? AND client_message_id = ?`);
        this.stmtConversationSeq = this.db.prepare('UPDATE conversations SET next_seq = next_seq + 1 WHERE id = ? RETURNING next_seq');
        this.stmtInsertMessage = this.db.prepare(`INSERT INTO messages
              (id, conversation_id, sender_id, client_message_id, seq, body, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`);
        this.stmtSyncPage = this.db.prepare(`SELECT id, conversation_id AS conversationId, sender_id AS senderId,
              client_message_id AS clientMessageId, seq, body, created_at AS createdAt
       FROM messages
       WHERE conversation_id = ? AND seq > ?
       ORDER BY seq ASC
       LIMIT ?`);
        this.stmtListPage = this.db.prepare(`SELECT id, conversation_id AS conversationId, sender_id AS senderId,
              client_message_id AS clientMessageId, seq, body, created_at AS createdAt
       FROM messages
       WHERE conversation_id = ? AND seq < ?
       ORDER BY seq DESC
       LIMIT ?`);
    }
    findByClientMessageId(senderId, clientMessageId) {
        const row = this.stmtFindByClientMessageId.get(senderId, clientMessageId);
        return row ? messageRow(row) : null;
    }
    send(conversationId, senderId, clientMessageId, text) {
        const existing = this.findByClientMessageId(senderId, clientMessageId);
        if (existing)
            return { message: existing, isDuplicate: true };
        const commit = () => transaction(this.db, () => {
            const row = this.stmtConversationSeq.get(conversationId);
            const seq = Number(row?.next_seq - 1);
            const now = new Date().toISOString();
            const id = randomUUID();
            this.stmtInsertMessage.run(id, conversationId, senderId, clientMessageId, seq, text, now);
            return {
                id,
                conversationId,
                senderId,
                clientMessageId,
                seq,
                body: text,
                createdAt: now,
            };
        });
        return { message: commit(), isDuplicate: false };
    }
    syncPage(conversationId, afterSeq, limit) {
        const rows = this.stmtSyncPage.all(conversationId, afterSeq, limit + 1);
        const hasMore = rows.length > limit;
        return { messages: rows.slice(0, limit).map(messageRow), hasMore };
    }
    listPage(conversationId, beforeSeq, limit) {
        const bound = beforeSeq ?? Number.MAX_SAFE_INTEGER;
        const rows = this.stmtListPage.all(conversationId, bound, limit + 1);
        const hasMore = rows.length > limit;
        const messages = rows
            .slice(0, limit)
            .map(messageRow)
            .reverse();
        return { messages, hasMore };
    }
}
