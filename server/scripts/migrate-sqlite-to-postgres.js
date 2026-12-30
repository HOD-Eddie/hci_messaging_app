
import { DatabaseSync } from 'node:sqlite';
import { Pool } from 'pg';

const SQLITE_PATH =
  '/home/eddie-hod/hci-messaging-backups/server-app-20261229-111733.db';

const sqlite = new DatabaseSync(SQLITE_PATH, { readOnly: true });

const pg = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 1,
});

const tables = [
  'users',
  'conversations',
  'sessions',
  'conversation_members',
  'dm_pairs',
  'messages',
  'email_codes',
];

async function main() {
  const client = await pg.connect();

  try {
    await client.query('BEGIN');

    // Ensure this is still an empty destination.
    for (const table of tables) {
      const result = await client.query(
        `SELECT COUNT(*)::int AS count FROM "${table}"`
      );

      if (result.rows[0].count !== 0) {
        throw new Error(
          `Destination table "${table}" is not empty. Aborting migration.`
        );
      }
    }

    console.log('Destination verified empty.');

    for (const table of tables) {
      const rows = sqlite.prepare(`SELECT * FROM "${table}"`).all();

      if (rows.length === 0) {
        console.log(`${table}: 0 rows`);
        continue;
      }

      const columns = Object.keys(rows[0]);
      const columnSql = columns.map((column) => `"${column}"`).join(', ');
      const placeholders = columns.map((_, i) => `$${i + 1}`).join(', ');

      const insertSql = `
        INSERT INTO "${table}" (${columnSql})
        VALUES (${placeholders})
      `;

      for (const row of rows) {
        await client.query(
          insertSql,
          columns.map((column) => row[column])
        );
      }

      console.log(`${table}: ${rows.length} rows migrated`);
    }

    // Verify counts before committing.
    for (const table of tables) {
      const sourceCount = sqlite
        .prepare(`SELECT COUNT(*) AS count FROM "${table}"`)
        .get().count;

      const destination = await client.query(
        `SELECT COUNT(*)::int AS count FROM "${table}"`
      );

      const destinationCount = destination.rows[0].count;

      if (sourceCount !== destinationCount) {
        throw new Error(
          `Count mismatch in ${table}: SQLite=${sourceCount}, PostgreSQL=${destinationCount}`
        );
      }

      console.log(`${table}: verified (${destinationCount} rows)`);
    }

    await client.query('COMMIT');
    console.log('\nMigration completed successfully!');
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('\nMigration failed. Transaction rolled back.');
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    client.release();
  }
}

try {
  await main();
} finally {
  sqlite.close();
  await pg.end();
}
