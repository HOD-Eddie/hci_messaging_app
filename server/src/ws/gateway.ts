import type { FastifyInstance, FastifyRequest } from "fastify";
import fastifyWebsocket from "@fastify/websocket";
import type { SqlDatabase } from "../db/connection.js";
import { SessionStore } from "../domain/sessions.js";
import { ConversationService } from "../domain/conversations.js";
import { MessageService } from "../domain/messages.js";
import { parseCookie } from "../lib/cookie.js";
import { newToken } from "../lib/token.js";
import { TokenBucket } from "../lib/rateLimit.js";
import {
  ClientToServerSchema,
  serverEnvelope,
  Uuid,
  type ClientToServer,
  type MessagePayload,
} from "../protocol/envelope.js";
import type { ServerConfig } from "../config.js";

type RawSocket = {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  readonly readyState: number;
  readonly bufferedAmount: number;
  on(event: string, listener: (...args: unknown[]) => void): void;
};

interface SocketState {
  userId: string;
  lastSeen: number;
  pendingNonce: string | null;
}

export async function registerGateway(
  app: FastifyInstance,
  db: SqlDatabase,
  cfg: ServerConfig,
): Promise<{ close(): void }> {
  const sessions = new SessionStore(db);
  const conversations = new ConversationService(db);
  const messages = new MessageService(db);

  const sendBucket = new TokenBucket(
    cfg.rateLimitBurst,
    cfg.rateLimitRefillPer10s,
  );

  const sockets = new Map<RawSocket, SocketState>();
  const userSockets = new Map<string, Set<RawSocket>>();

  await app.register(async (fastify) => {
    await fastify.register(fastifyWebsocket, {
      options: { maxPayload: cfg.maxFrameBytes },
    });

    function isOriginAllowed(origin: string, req: FastifyRequest): boolean {
      if (cfg.allowedOrigins.includes(origin)) return true;

      try {
        return new URL(origin).host === req.headers.host;
      } catch {
        return false;
      }
    }

    fastify.get("/ws", { websocket: true }, async (connection, request) => {
      const socket = connection as unknown as RawSocket;
      const origin = request.headers.origin;

      if (
        typeof origin === "string" &&
        origin.length > 0 &&
        !isOriginAllowed(origin, request)
      ) {
        socket.close(4003, "invalid origin");
        return;
      }

      const token = parseCookie(request.headers.cookie)?.hci_session;
      const now = new Date().toISOString();

      const session = token
        ? await sessions.findSessionByToken(token, now)
        : null;

      if (!session) {
        socket.close(4001, "unauthenticated");
        return;
      }

      const state: SocketState = {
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

      socket.send(
        serverEnvelope("ready", {
          user: {
            id: session.user.id,
            email: session.user.email,
            displayName: session.user.displayName,
          },
          serverTime: now,
          limits: { maxFrameBytes: cfg.maxFrameBytes },
        }),
      );

      const removeSocket = () => {
        sockets.delete(socket);
        userSet.delete(socket);

        if (userSet.size === 0) {
          userSockets.delete(state.userId);
        }
      };

      socket.on("close", removeSocket);
      socket.on("error", removeSocket);

      socket.on("message", (raw: unknown) => {
        const data =
          typeof raw === "string"
            ? raw
            : Buffer.from(raw as Uint8Array).toString("utf8");

        state.lastSeen = Date.now();

        let parsed: unknown;

        try {
          parsed = JSON.parse(data);
        } catch {
          sendEnvelope(socket, "error", {
            code: "INVALID_PAYLOAD",
            message: "Frame must be a JSON object.",
          });
          return;
        }

        const result = ClientToServerSchema.safeParse(parsed);

        if (!result.success) {
          const maybeSend = parsed as {
            type?: unknown;
            payload?: { clientMessageId?: unknown };
          };

          const cmid = maybeSend?.payload?.clientMessageId;

          if (
            maybeSend?.type === "message.send" &&
            typeof cmid === "string" &&
            Uuid.safeParse(cmid).success
          ) {
            sendEnvelope(socket, "message.rejected", {
              clientMessageId: cmid,
              code: "INVALID_PAYLOAD",
              retryable: false,
              message: "Message could not be sent.",
            });
          } else {
            sendEnvelope(socket, "error", {
              code: "INVALID_PAYLOAD",
              message: "Malformed client-to-server envelope.",
            });
          }

          return;
        }

        void handleMessage(socket, state, result.data as ClientToServer).catch(
          () => {
            sendEnvelope(socket, "error", {
              code: "INTERNAL",
              retryable: true,
              message: "Something went wrong. Try again.",
            });
          },
        );
      });
    });
  });

  const heartbeatTimer = setInterval(() => {
    const now = Date.now();

    for (const [socket, state] of sockets) {
      if (now - state.lastSeen > cfg.heartbeatTimeoutMs) {
        socket.close(1011, "heartbeat timeout");
        continue;
      }

      state.pendingNonce = newToken();

      sendEnvelope(socket, "heartbeat", {
        nonce: state.pendingNonce,
      });
    }
  }, cfg.heartbeatIntervalMs);

  async function handleMessage(
    socket: RawSocket,
    state: SocketState,
    msg: ClientToServer,
  ): Promise<void> {
    switch (msg.type) {
      case "heartbeat.ack": {
        if (state.pendingNonce && msg.payload.nonce === state.pendingNonce) {
          state.pendingNonce = null;
          state.lastSeen = Date.now();
        }

        return;
      }

      case "sync.request": {
        const conversationsOut: Array<{
          id: string;
          kind: string;
          createdAt: string;
        }> = [];

        const messagesOut: MessagePayload[] = [];

        const receiptsOut: Array<{
          conversationId: string;
          lastDeliveredSeq: number;
          lastReadSeq: number;
        }> = [];

        let hasMore = false;
        const seen = new Set<string>();

        for (const cursor of msg.payload.cursors) {
          if (seen.has(cursor.conversationId)) continue;

          seen.add(cursor.conversationId);

          if (
            !(await conversations.isMember(cursor.conversationId, state.userId))
          ) {
            sendEnvelope(socket, "error", {
              code: "FORBIDDEN",
              message: `Not a member of conversation ${cursor.conversationId}`,
            });

            continue;
          }

          const convResult = await db.query(
            `SELECT id, kind, created_at AS "createdAt"
             FROM conversations
             WHERE id = $1`,
            [cursor.conversationId],
          );

          const conv = convResult.rows[0] as
            { id: string; kind: string; createdAt: string } | undefined;

          if (conv) {
            conversationsOut.push(conv);
          }

          const page = await messages.syncPage(
            cursor.conversationId,
            cursor.lastSeq,
            50,
          );

          messagesOut.push(...page.messages);

          if (page.hasMore) {
            hasMore = true;
          }

          const receiptResult = await db.query(
            `SELECT last_delivered_seq AS "lastDeliveredSeq",
                    last_read_seq AS "lastReadSeq"
             FROM conversation_members
             WHERE conversation_id = $1 AND user_id = $2`,
            [cursor.conversationId, state.userId],
          );

          const receipt = receiptResult.rows[0] as
            { lastDeliveredSeq: number; lastReadSeq: number } | undefined;

          if (receipt) {
            receiptsOut.push({
              conversationId: cursor.conversationId,
              lastDeliveredSeq: Number(receipt.lastDeliveredSeq) || 0,
              lastReadSeq: Number(receipt.lastReadSeq) || 0,
            });
          }
        }

        sendEnvelope(socket, "sync.result", {
          conversations: conversationsOut,
          messages: messagesOut,
          receipts: receiptsOut,
          hasMore,
        });

        return;
      }

      case "message.send": {
        const { conversationId, clientMessageId, text } = msg.payload;

        if (!(await conversations.isMember(conversationId, state.userId))) {
          sendEnvelope(socket, "message.rejected", {
            clientMessageId,
            code: "FORBIDDEN",
            retryable: false,
            message: "You can't send messages in this conversation.",
          });

          return;
        }

        const { allowed, retryAfterMs } = sendBucket.check(
          `send:${state.userId}`,
        );

        if (!allowed) {
          sendEnvelope(socket, "message.rejected", {
            clientMessageId,
            code: "RATE_LIMITED",
            message: `Sending too fast. Try again in ${Math.max(
              1,
              Math.ceil(retryAfterMs / 1000),
            )} seconds.`,
            retryable: true,
            retryAfterMs,
          });

          return;
        }

        let result: Awaited<ReturnType<MessageService["send"]>>;

        try {
          result = await messages.send(
            conversationId,
            state.userId,
            clientMessageId,
            text,
          );
        } catch (err) {
          app.log.error(
            {
              conversationId,
              errorName: err instanceof Error ? err.name : "UnknownError",
            },
            "message send failed",
          );

          sendEnvelope(socket, "message.rejected", {
            clientMessageId,
            code: "INTERNAL",
            retryable: true,
            message: "Message wasn't sent. Try again.",
          });

          return;
        }

        const outMsg: MessagePayload = {
          id: result.message.id,
          conversationId: result.message.conversationId,
          senderId: result.message.senderId,
          clientMessageId: result.message.clientMessageId,
          seq: result.message.seq,
          body: result.message.body,
          createdAt: result.message.createdAt,
        };

        sendEnvelope(socket, "message.ack", {
          clientMessageId,
          message: outMsg,
        });

        if (!result.isDuplicate) {
          await broadcastToConversation(
            conversationId,
            serverEnvelope("message.new", { message: outMsg }),
            socket,
          );
        }

        return;
      }

      default: {
        sendEnvelope(socket, "error", {
          code: "UNKNOWN_TYPE",
          message: `Unknown client message type: ${(msg as { type: string }).type}`,
        });
      }
    }
  }

  async function broadcastToConversation(
    conversationId: string,
    frame: string,
    exclude?: RawSocket,
  ): Promise<void> {
    const userIds = await conversations.memberUserIds(conversationId);

    for (const userId of userIds) {
      const set = userSockets.get(userId);

      if (!set) continue;

      for (const socket of set) {
        if (socket === exclude) continue;

        if (
          socket.readyState !== 1 ||
          socket.bufferedAmount > cfg.slowConsumerBytes
        ) {
          socket.close(1011, "slow consumer");
          continue;
        }

        socket.send(frame);
      }
    }
  }

  function sendEnvelope(
    socket: RawSocket,
    type:
      | "error"
      | "heartbeat"
      | "ready"
      | "message.ack"
      | "message.new"
      | "sync.result"
      | "message.rejected",
    payload: unknown,
    requestId?: string,
  ): void {
    if (
      socket.readyState !== 1 ||
      socket.bufferedAmount > cfg.slowConsumerBytes
    ) {
      socket.close(1011, "slow consumer");
      return;
    }

    socket.send(serverEnvelope(type, payload, requestId));
  }

  return {
    close(): void {
      clearInterval(heartbeatTimer);

      for (const socket of sockets.keys()) {
        socket.close(1001, "server shutting down");
      }
    },
  };
}
