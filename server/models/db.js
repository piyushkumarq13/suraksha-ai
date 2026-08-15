import { createClient } from '@libsql/client';
import { DB_URL, DB_TOKEN } from '../config/index.js';

if (!DB_URL) {
  console.warn('[db] TURSO_DATABASE_URL not set. Database calls will fail until configured. See server/.env.example');
}

export const db = createClient({
  url: DB_URL || 'file:./suraksha-dev.db',
  authToken: DB_TOKEN,
});

// Serialize a JS value (array / object) to a JSON TEXT column.
export const toJSON = (value) => {
  if (value === null || value === undefined) return null;
  return JSON.stringify(value);
};

// Deserialize a JSON TEXT column back to its original array/object, or a plain value.
export const fromJSON = (value, fallback = null) => {
  if (value === null || value === undefined || value === '') return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};

// Run a migration/init script (array of SQL statements). Used by npm run db:init.
export async function executeBatch(statements) {
  for (const sql of statements) {
    if (sql.trim()) await db.execute(sql);
  }
}