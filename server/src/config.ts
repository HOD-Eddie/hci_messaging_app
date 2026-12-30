export type CookieSameSite = "lax" | "strict" | "none";

export interface ServerConfig {
  port: number;
  host: string;
  nodeEnv: string;
  databaseUrl: string;
  emailWebhookUrl: string;
  emailWebhookSecret: string;
  cookieSecure: boolean;
  cookieSameSite: CookieSameSite;
  sessionTtlMs: number;
  heartbeatIntervalMs: number;
  heartbeatTimeoutMs: number;
  maxFrameBytes: number;
  slowConsumerBytes: number;
  rateLimitBurst: number;
  rateLimitRefillPer10s: number;
  allowedOrigins: string[];
  logLevel: string;
}

export function config(): ServerConfig {
  return {
    port: Number(process.env.PORT ?? 3000),
    host: process.env.HOST ?? "0.0.0.0",
    nodeEnv: process.env.NODE_ENV ?? "development",
    databaseUrl: process.env.DATABASE_URL ?? "",
    emailWebhookUrl: process.env.EMAIL_WEBHOOK_URL ?? "",
    emailWebhookSecret: process.env.EMAIL_WEBHOOK_SECRET ?? "",
    cookieSecure:
      process.env.COOKIE_SECURE === "true" ||
      process.env.NODE_ENV === "production",
    cookieSameSite: (process.env.COOKIE_SAME_SITE ?? "lax") as CookieSameSite,
    sessionTtlMs: Number(
      process.env.SESSION_TTL_MS ?? 30 * 24 * 60 * 60 * 1000,
    ),
    heartbeatIntervalMs: Number(process.env.HEARTBEAT_INTERVAL_MS ?? 20000),
    heartbeatTimeoutMs: Number(process.env.HEARTBEAT_TIMEOUT_MS ?? 45000),
    maxFrameBytes: Number(process.env.MAX_FRAME_BYTES ?? 32 * 1024),
    slowConsumerBytes: Number(process.env.SLOW_CONSUMER_BYTES ?? 1024 * 1024),
    rateLimitBurst: Number(process.env.RATE_LIMIT_BURST ?? 10),
    rateLimitRefillPer10s: Number(process.env.RATE_LIMIT_REFILL_PER_10S ?? 20),
    allowedOrigins: (process.env.ALLOWED_ORIGINS ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    logLevel: process.env.LOG_LEVEL ?? "info",
  };
}
