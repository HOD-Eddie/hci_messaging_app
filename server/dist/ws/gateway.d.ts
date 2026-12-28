import type { FastifyInstance } from 'fastify';
import type { SqlDatabase } from '../db/connection.js';
import type { ServerConfig } from '../config.js';
export declare function registerGateway(app: FastifyInstance, db: SqlDatabase, cfg: ServerConfig): Promise<{
    close(): void;
}>;
