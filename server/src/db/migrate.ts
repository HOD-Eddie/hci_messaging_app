
import { readFileSync } from 'node:fs'
import type { SqlDatabase } from './connection.js'

export async function migrate(db: SqlDatabase): Promise<void> {
  const sql = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8')
  await db.query(sql)
}
