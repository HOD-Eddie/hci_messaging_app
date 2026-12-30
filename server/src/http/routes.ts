import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { randomInt, randomUUID } from "node:crypto";
import type { SqlDatabase } from "../db/connection.js";
import { SessionStore } from "../domain/sessions.js";
import { ConversationService } from "../domain/conversations.js";
import { MessageService } from "../domain/messages.js";
import { AuthCodeService } from "../domain/authCodes.js";
import { hashPassword, verifyPassword } from "../lib/password.js";
import { newToken } from "../lib/token.js";
import { sendLoginCodeEmail } from "../lib/email.js";
import { TokenBucket } from "../lib/rateLimit.js";
import { Email, Limits } from "@hci-messenger/shared";
import type { ServerConfig } from "../config.js";

declare module "fastify" {
  interface FastifyRequest {
    user?: { id: string; email: string; displayName: string };
  }
}

export interface ApiError extends Error {
  statusCode?: number;
  code?: string;
  retryAfterMs?: number;
}

export function apiError(
  statusCode: number,
  code: string,
  message: string,
  retryAfterMs?: number,
): ApiError {
  const err: ApiError = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  if (retryAfterMs !== undefined) err.retryAfterMs = retryAfterMs;
  return err;
}

function parseInput<T extends z.ZodTypeAny>(
  schema: T,
  input: unknown,
): z.infer<T> {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw apiError(
      400,
      "INVALID_REQUEST",
      "Check the highlighted fields and try again.",
    );
  }
  return result.data;
}

const SignupBody = z.object({
  email: Email,
  password: z.string().min(12).max(128),
  displayName: z.string().trim().min(1).max(64).optional(),
  rememberMe: z.boolean().optional(),
});

const LoginBody = z.object({
  email: Email,
  password: z.string().min(1).max(128),
  rememberMe: z.boolean().optional(),
});

const CodeRequestBody = z.object({ email: Email });
const CodeVerifyBody = z.object({
  email: Email,
  code: z.string().trim().min(1).max(12),
});

const AccountPatchBody = z.object({
  displayName: z.string().trim().min(1).max(64),
});

const CreateConversationBody = z.union([
  z.object({ otherUserId: z.string().uuid() }),
  z.object({ email: Email }),
]);

const MessagesQuery = z.object({
  limit: z
    .string()
    .regex(/^\d+$/)
    .transform((s) => Math.min(Math.max(Number(s), 1), 100))
    .default("50"),
  before: z
    .string()
    .regex(/^\d+$/)
    .transform((s) => Number(s))
    .optional(),
});

const ReadBody = z.object({
  upToSeq: z.number().int().nonnegative(),
});

function requireUser(request: unknown): {
  id: string;
  email: string;
  displayName: string;
} {
  const user = (
    request as { user?: { id: string; email: string; displayName: string } }
  ).user;
  if (!user) {
    throw apiError(401, "UNAUTHENTICATED", "Sign in to continue.");
  }
  return user;
}

function setSessionCookie(
  reply: FastifyReply,
  token: string,
  rememberMe: boolean,
  cfg: ServerConfig,
): void {
  reply.setCookie("hci_session", token, {
    path: "/",
    httpOnly: true,
    sameSite: cfg.cookieSameSite,
    secure: cfg.cookieSecure,
    ...(rememberMe ? { maxAge: cfg.sessionTtlMs / 1000 } : {}),
  });
}

function rateLimitedError(retryAfterMs: number): ApiError {
  const seconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
  return apiError(
    429,
    "RATE_LIMITED",
    `Too many attempts. Try again in ${seconds} seconds.`,
    retryAfterMs,
  );
}

export function registerHttpRoutes(
  app: FastifyInstance,
  db: SqlDatabase,
  cfg: ServerConfig,
): void {
  const sessions = new SessionStore(db);
  const conversations = new ConversationService(db);
  const messages = new MessageService(db);
  const authCodes = new AuthCodeService(db);
  const authIpBucket = new TokenBucket(10, 20);
  const codeCooldowns = new Map<string, number>();

  app.addHook("preHandler", async (request) => {
    const token = request.cookies["hci_session"];
    if (!token) return;
    const now = new Date().toISOString();
    const session = await sessions.findSessionByToken(token, now);
    if (session) request.user = session.user;
    await sessions.expireSessions(now);
  });

  app.get("/api/health", async () => ({
    status: "ok",
    time: new Date().toISOString(),
  }));

  app.post("/api/auth/signup", async (request, reply) => {
    const ip = request.ip ?? "unknown";
    const { allowed, retryAfterMs } = authIpBucket.check(`signup:${ip}`);
    if (!allowed) throw rateLimitedError(retryAfterMs);

    const body = parseInput(SignupBody, request.body);
    if (await sessions.findUserByEmail(body.email)) {
      throw apiError(
        409,
        "EMAIL_IN_USE",
        "An account with this email already exists.",
      );
    }

    const now = new Date().toISOString();
    const id = randomUUID();
    const passwordHash = await hashPassword(body.password);
    const displayName =
      body.displayName ?? body.email.split("@")[0] ?? body.email;

    try {
      await db.query(
        `INSERT INTO users
         (id, email, password_hash, display_name, created_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, body.email, passwordHash, displayName, now],
      );
    } catch {
      throw apiError(
        409,
        "EMAIL_IN_USE",
        "An account with this email already exists.",
      );
    }

    const token = newToken();
    const expiresAt = new Date(Date.now() + cfg.sessionTtlMs).toISOString();
    await sessions.createSession(id, token, expiresAt, now);
    setSessionCookie(reply, token, body.rememberMe === true, cfg);

    return reply.status(201).send({
      user: { id, email: body.email, displayName },
    });
  });

  app.post("/api/auth/login", async (request, reply) => {
    const ip = request.ip ?? "unknown";
    const { allowed, retryAfterMs } = authIpBucket.check(`login:${ip}`);
    if (!allowed) throw rateLimitedError(retryAfterMs);

    const body = parseInput(LoginBody, request.body);
    const user = await sessions.findUserByEmail(body.email);
    if (!user || !(await verifyPassword(body.password, user.passwordHash))) {
      throw apiError(
        401,
        "INVALID_CREDENTIALS",
        "That email or password doesn't match. Try again.",
      );
    }

    const now = new Date().toISOString();
    await sessions.expireSessions(now);
    const token = newToken();
    const expiresAt = new Date(Date.now() + cfg.sessionTtlMs).toISOString();
    await sessions.createSession(user.id, token, expiresAt, now);
    setSessionCookie(reply, token, body.rememberMe === true, cfg);

    return {
      user: { id: user.id, email: user.email, displayName: user.displayName },
    };
  });

  app.post("/api/auth/code/request", async (request) => {
    const ip = request.ip ?? "unknown";
    const { allowed, retryAfterMs } = authIpBucket.check(`code-request:${ip}`);
    if (!allowed) throw rateLimitedError(retryAfterMs);

    const body = parseInput(CodeRequestBody, request.body);
    const nowMs = Date.now();
    const cooldownUntil = codeCooldowns.get(body.email) ?? 0;
    if (nowMs < cooldownUntil) {
      throw rateLimitedError(cooldownUntil - nowMs);
    }
    codeCooldowns.set(body.email, nowMs + Limits.codeResendMs);

    const code = randomInt(0, 1_000_000)
      .toString()
      .padStart(Limits.codeLength, "0");
    const codeHash = await hashPassword(code);
    const now = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + Limits.codeTtlMs).toISOString();

    const user = await sessions.findUserByEmail(body.email);

    if (user) {
      await authCodes.replaceActive(user.id, codeHash, now, expiresAt);

      try {
        await sendLoginCodeEmail(
          user.email,
          code,
          Math.ceil(Limits.codeTtlMs / 60000),
        );
      } catch (error) {
        const activeCode = await authCodes.findActive(user.id, now);

        if (activeCode) {
          await authCodes.consume(activeCode.id, new Date().toISOString());
        }

        request.log.error(
          { err: error },
          "Failed to deliver login verification email",
        );

        throw apiError(
          502,
          "EMAIL_DELIVERY_FAILED",
          "We couldn't send your verification code. Please try again.",
        );
      }
    }

    return {
      ok: true,
      ...(cfg.nodeEnv !== "production" && user ? { devCode: code } : {}),
    };
  });

  app.post("/api/auth/code/verify", async (request, reply) => {
    const ip = request.ip ?? "unknown";
    const { allowed, retryAfterMs } = authIpBucket.check(`code-verify:${ip}`);
    if (!allowed) throw rateLimitedError(retryAfterMs);

    const body = parseInput(CodeVerifyBody, request.body);
    const invalid = () =>
      apiError(401, "INVALID_CODE", "That code is incorrect or has expired.");
    if (!/^\d{6}$/.test(body.code)) throw invalid();

    const user = await sessions.findUserByEmail(body.email);
    if (!user) throw invalid();

    const now = new Date().toISOString();
    const row = await authCodes.findActive(user.id, now);
    if (!row || row.attempts >= 5) {
      if (row) await authCodes.consume(row.id, now);
      throw invalid();
    }

    const matches = await verifyPassword(body.code, row.codeHash);
    if (!matches) {
      await authCodes.recordFailure(row.id);
      if (row.attempts + 1 >= 5) await authCodes.consume(row.id, now);
      throw invalid();
    }

    await authCodes.consume(row.id, now);
    const token = newToken();
    const expiresAt = new Date(Date.now() + cfg.sessionTtlMs).toISOString();
    await sessions.createSession(user.id, token, expiresAt, now);
    setSessionCookie(reply, token, false, cfg);

    return {
      user: { id: user.id, email: user.email, displayName: user.displayName },
    };
  });

  app.post("/api/auth/logout", async (request, reply) => {
    requireUser(request);
    const token = request.cookies["hci_session"];
    if (token) await sessions.revokeSession(token);
    reply.clearCookie("hci_session", {
      path: "/",
      sameSite: cfg.cookieSameSite,
      secure: cfg.cookieSecure,
    });
    return { ok: true };
  });

  app.get("/api/auth/session", async (request) => {
    const user = requireUser(request);
    return { user };
  });

  app.patch("/api/account", async (request) => {
    const user = requireUser(request);
    const body = parseInput(AccountPatchBody, request.body);
    await sessions.updateDisplayName(user.id, body.displayName);
    return { user: { ...user, displayName: body.displayName } };
  });

  app.get("/api/conversations", async (request) => {
    const user = requireUser(request);
    return { conversations: await conversations.listForUser(user.id) };
  });

  app.post("/api/conversations", async (request, reply) => {
    const user = requireUser(request);
    const body = parseInput(CreateConversationBody, request.body);

    let other: { id: string } | null;
    if ("email" in body) {
      const found = await sessions.findUserByEmail(body.email);
      other = found ? { id: found.id } : null;
      if (!other) {
        return reply.status(404).send({
          code: "NOT_FOUND",
          message: "No account matches that email.",
        });
      }
    } else {
      const found = await sessions.findUserById(body.otherUserId);
      other = found ? { id: found.id } : null;
      if (!other) {
        return reply.status(404).send({
          code: "NOT_FOUND",
          message: "User not found.",
        });
      }
    }

    if (other.id === user.id) {
      return reply.status(400).send({
        code: "INVALID_REQUEST",
        message: "You can't start a chat with yourself.",
      });
    }

    const id = await conversations.createDm(user.id, other.id);
    return { conversationId: id };
  });

  app.post(
    "/api/conversations/:conversationId/read",
    async (request, reply) => {
      const user = requireUser(request);
      const { conversationId } = request.params as { conversationId: string };
      if (!(await conversations.isMember(conversationId, user.id))) {
        return reply.status(403).send({
          code: "FORBIDDEN",
          message: "You are not a member of this conversation.",
        });
      }
      const body = parseInput(ReadBody, request.body);
      const lastReadSeq = await conversations.markRead(
        conversationId,
        user.id,
        body.upToSeq,
      );
      return { lastReadSeq };
    },
  );

  app.get(
    "/api/conversations/:conversationId/messages",
    async (request, reply) => {
      const user = requireUser(request);
      const { conversationId } = request.params as { conversationId: string };
      if (!(await conversations.isMember(conversationId, user.id))) {
        return reply.status(403).send({
          code: "FORBIDDEN",
          message: "You are not a member of this conversation.",
        });
      }
      const { limit, before } = parseInput(MessagesQuery, request.query);
      const page = await messages.listPage(
        conversationId,
        before ?? null,
        limit,
      );
      return {
        messages: page.messages,
        hasMore: page.hasMore,
        nextBefore: page.messages[0]?.seq ?? null,
      };
    },
  );
}
