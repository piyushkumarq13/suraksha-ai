-- Part B: AI Emergency Voice Call — session + message tables.
-- Additive only: new tables + safe additive widening of audit_log.entity_type.

CREATE TABLE IF NOT EXISTS call_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_token TEXT NOT NULL UNIQUE,
  citizen_session TEXT,
  language TEXT NOT NULL DEFAULT 'en',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','expired')),
  suggested_type TEXT,
  lat REAL,
  lng REAL,
  description TEXT,
  turn_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT,
  started_at TEXT,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS call_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  call_session_id INTEGER NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user','assistant','system')),
  content TEXT NOT NULL,
  meta TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (call_session_id) REFERENCES call_sessions(id)
);

CREATE INDEX IF NOT EXISTS idx_call_messages_session ON call_messages(call_session_id);
CREATE INDEX IF NOT EXISTS idx_call_sessions_status ON call_sessions(status);
CREATE INDEX IF NOT EXISTS idx_call_sessions_updated ON call_sessions(updated_at);

-- Disaster timestamp captured on the call (before it becomes a disaster_post)
-- so citizens can jump straight to live tracking when dispatched.
CREATE TABLE IF NOT EXISTS call_disaster_links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  call_session_id INTEGER NOT NULL,
  disaster_post_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (call_session_id) REFERENCES call_sessions(id),
  FOREIGN KEY (disaster_post_id) REFERENCES disaster_posts(id)
);

-- Fresh call-retention events decide, per the denial of call.session, whether
-- a room is dispatched off-hook. Kept as an additive, persistent audit trail;
-- the district "run cleanup now" action writes a row here too.
CREATE TABLE IF NOT EXISTS retention_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_by TEXT NOT NULL DEFAULT 'system',
  actor_id INTEGER,
  sessions_deleted INTEGER NOT NULL DEFAULT 0,
  cutoff_iso TEXT,
  reason TEXT,
  created_at TEXT NOT NULL
);

-- Additive widening of audit_log.entity_type so a completed call dispatch /
-- retention cleanup can be recorded there with an honest entity_type.
-- Audit_log has no inbound FK and no other dependents, so this rebuild is safe
-- and preserves existing rows.
CREATE TABLE IF NOT EXISTS audit_log_v2 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('disaster_post','alert','dispatch','ngo_registration','broadcast','shelter','call_session','call_retention')),
  entity_id INTEGER,
  action TEXT,
  actor_type TEXT CHECK (actor_type IN ('system','ngo','district_official')),
  actor_id INTEGER,
  notes TEXT,
  created_at TEXT NOT NULL
);

INSERT INTO audit_log_v2 (id, entity_type, entity_id, action, actor_type, actor_id, notes, created_at)
  SELECT id, entity_type, entity_id, action, actor_type, actor_id, notes, created_at FROM audit_log;

DROP TABLE audit_log;
ALTER TABLE audit_log_v2 RENAME TO audit_log;