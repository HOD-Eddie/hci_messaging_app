import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { openDb } from './connection.js'

export function migrate(db: DatabaseSync = openDb()): void {
  const sql = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8')
  db.exec(sql)
}
