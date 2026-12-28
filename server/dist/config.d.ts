export type CookieSameSite = 'lax' | 'strict' | 'none';
export interface ServerConfig {
    port: number;
    host: string;
    nodeEnv: string;
    dbPath: string;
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
export declare function config(): ServerConfig;
