import { readFileSync } from 'node:fs';
import { openDb } from './connection.js';
export function migrate(db = openDb()) {
    const sql = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
    db.exec(sql);
}
