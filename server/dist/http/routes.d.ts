import type { FastifyInstance } from 'fastify';
import type { SqlDatabase } from '../db/connection.js';
import type { ServerConfig } from '../config.js';
declare module 'fastify' {
    interface FastifyRequest {
        user?: {
            id: string;
            email: string;
            displayName: string;
        };
    }
}
export interface ApiError extends Error {
    statusCode?: number;
    code?: string;
    retryAfterMs?: number;
}
export declare function apiError(statusCode: number, code: string, message: string, retryAfterMs?: number): ApiError;
export declare function registerHttpRoutes(app: FastifyInstance, db: SqlDatabase, cfg: ServerConfig): void;
