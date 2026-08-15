import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { db, executeBatch } from '../models/db.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(__dirname, '../db/migrations');

// Track which migrations have already been applied so re-runs are safe and
// only new migration files execute.
await db.execute(`CREATE TABLE IF NOT EXISTS schema_migrations (
  name TEXT PRIMARY KEY,
  migration_key TEXT,
  applied_at TEXT NOT NULL DEFAULT (datetime('now'))
)`);

const files = readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort(); // natural order: 001_..., 002_...

for (const file of files) {
  const applied = await db.execute({
    sql: `SELECT 1 FROM schema_migrations WHERE migration_key = ?`,
    args: [file],
  });
  if (applied.rows.length > 0) {
    console.log(`[db] skip ${file} (already applied)`);
    continue;
  }

  const sql = readFileSync(join(migrationsDir, file), 'utf8');
  const statements = sql
    .replace(/--[^\r\n]*/g, '')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);

  await executeBatch(statements);
  await db.execute({
    sql: `INSERT INTO schema_migrations (name, migration_key) VALUES (?, ?)`,
    args: [file, file],
  });
  console.log(`[db] applied ${file}`);
}

console.log('[db] schema initialized.');
process.exit(0);