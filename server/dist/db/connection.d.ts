import { DatabaseSync } from 'node:sqlite';
export type SqlDatabase = DatabaseSync;
export declare function openDb(dbPath?: string): SqlDatabase;
export declare function transaction<T>(db: SqlDatabase, fn: () => T): T;
