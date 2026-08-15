import { db } from '../models/db.js';
import { CALL_DATA_RETENTION_HOURS } from '../config/index.js';

/**
 * Permanently delete call data (sessions + transcripts + dispatch links)
 * that has not been touched for CALL_DATA_RETENTION_HOURS. Writes a row to the
 * retention_log table and an audit_log entry (entity_type 'call_retention').
 */
export async function purgeExpiredCalls({ actorType = 'system', actorId = null, actorLabel = 'system' } = {}) {
  const hours = CALL_DATA_RETENTION_HOURS;
  const cutoff = new Date(Date.now() - hours * 3600 * 1000).toISOString();
  const now = new Date().toISOString();

  const expired = await db.execute({
    sql: `SELECT id FROM call_sessions WHERE updated_at IS NULL OR updated_at < ?`,
    args: [cutoff],
  });
  const ids = expired.rows.map((r) => Number(r.id));

  if (ids.length) {
    const placeholders = ids.map(() => '?').join(',');
    await db.execute({
      sql: `DELETE FROM call_messages WHERE call_session_id IN (${placeholders})`,
      args: ids,
    });
    await db.execute({
      sql: `DELETE FROM call_disaster_links WHERE call_session_id IN (${placeholders})`,
      args: ids,
    });
    await db.execute({
      sql: `DELETE FROM call_sessions WHERE id IN (${placeholders})`,
      args: ids,
    });
  }

  await db.execute({
    sql: `INSERT INTO retention_log (run_by, actor_id, sessions_deleted, cutoff_iso, reason, created_at)
          VALUES (?,?,?,?,?,?)`,
    args: [actorLabel, actorId, ids.length, cutoff, `Auto-purge of call data older than ${hours}h`, now],
  });

  // Honest audit_log trail — entity_type 'call_retention' was added in migration 002.
  await db.execute({
    sql: `INSERT INTO audit_log (entity_type, entity_id, action, actor_type, actor_id, notes, created_at)
          VALUES ('call_retention', ?, ?, ?, ?, ?, ?)`,
    args: [null, 'call_data_cleanup', actorType, actorId,
      `Purged ${ids.length} call session(s) older than ${hours}h (cutoff ${cutoff})`, now],
  });

  return { sessions_deleted: ids.length, cutoff, retention_hours: hours };
}

/** Schedule the recurring retention job. Returns the interval handle. */
export function scheduleRetention({ intervalMs = 3600 * 1000, label = 'retention-job' } = {}) {
  // Run once shortly after boot, then on the interval.
  const run = () => {
    purgeExpiredCalls({ actorType: 'system', actorLabel: label })
      .then((r) => {
        if (r.sessions_deleted > 0) console.log(`[retention] purged ${r.sessions_deleted} call session(s)`);
      })
      .catch((err) => console.warn('[retention] purge failed:', err.message));
  };
  run();
  return setInterval(run, intervalMs);
}