import { randomUUID } from 'node:crypto';
import { transaction } from '../db/connection.js';
function conversationRow(row) {
    return {
        id: row.id,
        kind: row.kind,
        createdAt: row.createdAt,
        lastReadSeq: Number(row.lastReadSeq) || 0,
        otherUserId: row.otherUserId ?? null,
        otherUserName: row.otherUserName ?? null,
        lastBody: row.lastBody ?? null,
        lastAt: row.lastAt ?? null,
        unread: Number(row.unread) || 0,
    };
}
export class ConversationService {
    db;
    stmtMembership;
    stmtDmPair;
    stmtInsertConversation;
    stmtInsertMember;
    stmtInsertDmPair;
    stmtList;
    stmtMembers;
    stmtMarkRead;
    constructor(db) {
        this.db = db;
        this.stmtMembership = this.db.prepare('SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?');
        this.stmtDmPair = this.db.prepare(`SELECT conversation_id AS conversationId FROM dm_pairs
       WHERE (user_low_id = ? AND user_high_id = ?)
          OR (user_low_id = ? AND user_high_id = ?)`);
        this.stmtInsertConversation = this.db.prepare('INSERT INTO conversations (id, kind, created_at) VALUES (?, ?, ?)');
        this.stmtInsertMember = this.db.prepare('INSERT INTO conversation_members (conversation_id, user_id, joined_at) VALUES (?, ?, ?)');
        this.stmtInsertDmPair = this.db.prepare('INSERT INTO dm_pairs (user_low_id, user_high_id, conversation_id) VALUES (?, ?, ?)');
        this.stmtList = this.db.prepare(`SELECT c.id, c.kind, c.created_at AS createdAt,
              cm.last_read_seq AS lastReadSeq,
              (SELECT u.id FROM conversation_members m
               JOIN users u ON u.id = m.user_id
               WHERE m.conversation_id = c.id AND m.user_id != cm.user_id
               LIMIT 1) AS otherUserId,
              (SELECT u.display_name FROM conversation_members m
               JOIN users u ON u.id = m.user_id
               WHERE m.conversation_id = c.id AND m.user_id != cm.user_id
               LIMIT 1) AS otherUserName,
              (SELECT m.body FROM messages m
               WHERE m.conversation_id = c.id ORDER BY seq DESC LIMIT 1) AS lastBody,
              (SELECT m.created_at FROM messages m
               WHERE m.conversation_id = c.id ORDER BY seq DESC LIMIT 1) AS lastAt,
              (SELECT COUNT(*) FROM messages m
               WHERE m.conversation_id = c.id
                 AND m.sender_id != cm.user_id
                 AND m.seq > cm.last_read_seq) AS unread
       FROM conversation_members cm
       JOIN conversations c ON c.id = cm.conversation_id
       WHERE cm.user_id = ?
       ORDER BY COALESCE(
         (SELECT MAX(m.created_at) FROM messages m WHERE m.conversation_id = c.id),
         c.created_at
       ) DESC, c.created_at DESC`);
        this.stmtMembers = this.db.prepare('SELECT user_id AS userId FROM conversation_members WHERE conversation_id = ?');
        this.stmtMarkRead = this.db.prepare(`UPDATE conversation_members
       SET last_read_seq = MAX(
         last_read_seq,
         MIN(?, MAX(0, (SELECT next_seq - 1 FROM conversations WHERE id = ?)))
       )
       WHERE conversation_id = ? AND user_id = ?
       RETURNING last_read_seq AS lastReadSeq`);
    }
    isMember(conversationId, userId) {
        return !!this.stmtMembership.get(conversationId, userId);
    }
    findDmPair(userA, userB) {
        const low = userA < userB ? userA : userB;
        const high = userA < userB ? userB : userA;
        const row = this.stmtDmPair.get(low, high, low, high);
        return row?.conversationId ?? null;
    }
    createDm(userA, userB) {
        const existing = this.findDmPair(userA, userB);
        if (existing)
            return existing;
        const now = new Date().toISOString();
        const id = randomUUID();
        transaction(this.db, () => {
            this.stmtInsertConversation.run(id, 'dm', now);
            this.stmtInsertMember.run(id, userA, now);
            this.stmtInsertMember.run(id, userB, now);
            const low = userA < userB ? userA : userB;
            const high = userA < userB ? userB : userA;
            this.stmtInsertDmPair.run(low, high, id);
        });
        return id;
    }
    listForUser(userId) {
        return this.stmtList
            .all(userId)
            .map((row) => conversationRow(row));
    }
    markRead(conversationId, userId, upToSeq) {
        const row = this.stmtMarkRead.get(upToSeq, conversationId, conversationId, userId);
        return Number(row?.lastReadSeq) || 0;
    }
    memberUserIds(conversationId) {
        return this.stmtMembers.all(conversationId).map((row) => row.userId);
    }
}
