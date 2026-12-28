import fastifyWebsocket from '@fastify/websocket';
import { SessionStore } from '../domain/sessions.js';
import { ConversationService } from '../domain/conversations.js';
import { MessageService } from '../domain/messages.js';
import { parseCookie } from '../lib/cookie.js';
import { newToken } from '../lib/token.js';
import { TokenBucket } from '../lib/rateLimit.js';
import { ClientToServerSchema, serverEnvelope, Uuid, } from '../protocol/envelope.js';
export async function registerGateway(app, db, cfg) {
    const sessions = new SessionStore(db);
    const conversations = new ConversationService(db);
    const messages = new MessageService(db);
    const sendBucket = new TokenBucket(cfg.rateLimitBurst, cfg.rateLimitRefillPer10s);
    const sockets = new Map();
    const userSockets = new Map();
    const conversationQueues = new Map();
    await app.register(async (fastify) => {
        await fastify.register(fastifyWebsocket, {
            options: { maxPayload: cfg.maxFrameBytes },
        });
        function isOriginAllowed(origin, req) {
            if (cfg.allowedOrigins.includes(origin))
                return true;
            try {
                return new URL(origin).host === req.headers.host;
            }
            catch {
                return false;
            }
        }
        fastify.get('/ws', { websocket: true }, (connection, request) => {
            const socket = connection;
            const origin = request.headers.origin;
            if (typeof origin === 'string' && origin.length > 0 && !isOriginAllowed(origin, request)) {
                socket.close(4003, 'invalid origin');
                return;
            }
            const token = parseCookie(request.headers.cookie)?.hci_session;
            const now = new Date().toISOString();
            const session = token ? sessions.findSessionByToken(token, now) : null;
            if (!session) {
                socket.close(4001, 'unauthenticated');
                return;
            }
            const state = {
                userId: session.user.id,
                lastSeen: Date.now(),
                pendingNonce: null,
            };
            sockets.set(socket, state);
            let userSet = userSockets.get(state.userId);
            if (!userSet) {
                userSet = new Set();
                userSockets.set(state.userId, userSet);
            }
            userSet.add(socket);
            socket.send(serverEnvelope('ready', {
                user: {
                    id: session.user.id,
                    email: session.user.email,
                    displayName: session.user.displayName,
                },
                serverTime: now,
                limits: { maxFrameBytes: cfg.maxFrameBytes },
            }));
            const removeSocket = () => {
                sockets.delete(socket);
                userSet.delete(socket);
                if (userSet.size === 0)
                    userSockets.delete(state.userId);
            };
            socket.on('close', removeSocket);
            socket.on('error', removeSocket);
            socket.on('message', (raw) => {
                const data = typeof raw === 'string'
                    ? raw
                    : Buffer.from(raw).toString('utf8');
                state.lastSeen = Date.now();
                let parsed;
                try {
                    parsed = JSON.parse(data);
                }
                catch {
                    sendEnvelope(socket, 'error', {
                        code: 'INVALID_PAYLOAD',
                        message: 'Frame must be a JSON object.',
                    });
                    return;
                }
                const result = ClientToServerSchema.safeParse(parsed);
                if (!result.success) {
                    const maybeSend = parsed;
                    const cmid = maybeSend?.payload?.clientMessageId;
                    if (maybeSend?.type === 'message.send' &&
                        typeof cmid === 'string' &&
                        Uuid.safeParse(cmid).success) {
                        sendEnvelope(socket, 'message.rejected', {
                            clientMessageId: cmid,
                            code: 'INVALID_PAYLOAD',
                            retryable: false,
                            message: 'Message could not be sent.',
                        });
                    }
                    else {
                        sendEnvelope(socket, 'error', {
                            code: 'INVALID_PAYLOAD',
                            message: 'Malformed client-to-server envelope.',
                        });
                    }
                    return;
                }
                void handleMessage(socket, state, result.data).catch(() => {
                    sendEnvelope(socket, 'error', {
                        code: 'INTERNAL',
                        retryable: true,
                        message: 'Something went wrong. Try again.',
                    });
                });
            });
        });
    });
    const heartbeatTimer = setInterval(() => {
        const now = Date.now();
        for (const [socket, state] of sockets) {
            if (now - state.lastSeen > cfg.heartbeatTimeoutMs) {
                socket.close(1011, 'heartbeat timeout');
                continue;
            }
            state.pendingNonce = newToken();
            sendEnvelope(socket, 'heartbeat', { nonce: state.pendingNonce });
        }
    }, cfg.heartbeatIntervalMs);
    async function handleMessage(socket, state, msg) {
        switch (msg.type) {
            case 'heartbeat.ack': {
                if (state.pendingNonce && msg.payload.nonce === state.pendingNonce) {
                    state.pendingNonce = null;
                    state.lastSeen = Date.now();
                }
                return;
            }
            case 'sync.request': {
                const conversationsOut = [];
                const messagesOut = [];
                const receiptsOut = [];
                let hasMore = false;
                const seen = new Set();
                const stmtReceipt = db.prepare(`SELECT last_delivered_seq AS lastDeliveredSeq,
                  last_read_seq AS lastReadSeq
           FROM conversation_members
           WHERE conversation_id = ? AND user_id = ?`);
                for (const cursor of msg.payload.cursors) {
                    if (seen.has(cursor.conversationId))
                        continue;
                    seen.add(cursor.conversationId);
                    if (!conversations.isMember(cursor.conversationId, state.userId)) {
                        sendEnvelope(socket, 'error', {
                            code: 'FORBIDDEN',
                            message: `Not a member of conversation ${cursor.conversationId}`,
                        });
                        continue;
                    }
                    const conv = db
                        .prepare('SELECT id, kind, created_at AS createdAt FROM conversations WHERE id = ?')
                        .get(cursor.conversationId);
                    if (conv)
                        conversationsOut.push(conv);
                    const page = messages.syncPage(cursor.conversationId, cursor.lastSeq, 50);
                    messagesOut.push(...page.messages);
                    if (page.hasMore)
                        hasMore = true;
                    const receipt = stmtReceipt.get(cursor.conversationId, state.userId);
                    if (receipt) {
                        receiptsOut.push({
                            conversationId: cursor.conversationId,
                            lastDeliveredSeq: Number(receipt.lastDeliveredSeq) || 0,
                            lastReadSeq: Number(receipt.lastReadSeq) || 0,
                        });
                    }
                }
                sendEnvelope(socket, 'sync.result', {
                    conversations: conversationsOut,
                    messages: messagesOut,
                    receipts: receiptsOut,
                    hasMore,
                });
                return;
            }
            case 'message.send': {
                const { conversationId, clientMessageId, text } = msg.payload;
                if (!conversations.isMember(conversationId, state.userId)) {
                    sendEnvelope(socket, 'message.rejected', {
                        clientMessageId,
                        code: 'FORBIDDEN',
                        retryable: false,
                        message: "You can't send messages in this conversation.",
                    });
                    return;
                }
                const { allowed, retryAfterMs } = sendBucket.check(`send:${state.userId}`);
                if (!allowed) {
                    sendEnvelope(socket, 'message.rejected', {
                        clientMessageId,
                        code: 'RATE_LIMITED',
                        message: `Sending too fast. Try again in ${Math.max(1, Math.ceil(retryAfterMs / 1000))} seconds.`,
                        retryable: true,
                        retryAfterMs,
                    });
                    return;
                }
                let result;
                try {
                    result = await serializeConversation(conversationId, () => messages.send(conversationId, state.userId, clientMessageId, text));
                }
                catch (err) {
                    app.log.error({
                        conversationId,
                        errorName: err instanceof Error ? err.name : 'UnknownError',
                    }, 'message send failed');
                    sendEnvelope(socket, 'message.rejected', {
                        clientMessageId,
                        code: 'INTERNAL',
                        retryable: true,
                        message: "Message wasn't sent. Try again.",
                    });
                    return;
                }
                const outMsg = {
                    id: result.message.id,
                    conversationId: result.message.conversationId,
                    senderId: result.message.senderId,
                    clientMessageId: result.message.clientMessageId,
                    seq: result.message.seq,
                    body: result.message.body,
                    createdAt: result.message.createdAt,
                };
                sendEnvelope(socket, 'message.ack', { clientMessageId, message: outMsg });
                if (!result.isDuplicate) {
                    await broadcastToConversation(conversationId, serverEnvelope('message.new', { message: outMsg }), socket);
                }
                return;
            }
            default: {
                sendEnvelope(socket, 'error', {
                    code: 'UNKNOWN_TYPE',
                    message: `Unknown client message type: ${msg.type}`,
                });
            }
        }
    }
    function serializeConversation(conversationId, work) {
        const previous = conversationQueues.get(conversationId) ?? Promise.resolve();
        const next = previous.then(work);
        conversationQueues.set(conversationId, next);
        return next;
    }
    async function broadcastToConversation(conversationId, frame, exclude) {
        const userIds = conversations.memberUserIds(conversationId);
        for (const userId of userIds) {
            const set = userSockets.get(userId);
            if (!set)
                continue;
            for (const socket of set) {
                if (socket === exclude)
                    continue;
                if (socket.readyState !== 1 || socket.bufferedAmount > cfg.slowConsumerBytes) {
                    socket.close(1011, 'slow consumer');
                    continue;
                }
                socket.send(frame);
            }
        }
    }
    function sendEnvelope(socket, type, payload, requestId) {
        if (socket.readyState !== 1 || socket.bufferedAmount > cfg.slowConsumerBytes) {
            socket.close(1011, 'slow consumer');
            return;
        }
        socket.send(serverEnvelope(type, payload, requestId));
    }
    return {
        close() {
            clearInterval(heartbeatTimer);
            for (const socket of sockets.keys()) {
                socket.close(1001, 'server shutting down');
            }
        },
    };
}
