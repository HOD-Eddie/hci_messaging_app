
import { Pool, type PoolClient } from 'pg'
import { config } from '../config.js'

export type SqlDatabase = Pool

export function openDb(): SqlDatabase {
  const databaseUrl = config().databaseUrl

  if (!databaseUrl) {
    throw new Error('DATABASE_URL environment variable is required.')
  }

  return new Pool({
    connectionString: databaseUrl,
    ssl: { rejectUnauthorized: false },
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  })
}

export async function transaction<T>(
  db: SqlDatabase,
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await db.connect()

  try {
    await client.query('BEGIN')
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}
