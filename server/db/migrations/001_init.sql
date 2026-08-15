-- Suraksha AI — Turso / libSQL schema (SQLite dialect)
-- Convention: INTEGER PRIMARY KEY AUTOINCREMENT ids | TEXT for strings/enums/JSON | REAL lat/lng | TEXT ISO timestamps

CREATE TABLE IF NOT EXISTS citizens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT,
  name TEXT,
  preferred_language TEXT DEFAULT 'en',
  last_known_location_lat REAL,
  last_known_location_lng REAL,
  created_at TEXT NOT NULL,
  verified INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS ngo_registrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('ngo','govt_rescue','hospital','fire_service')),
  registration_number TEXT,
  headquarters_lat REAL,
  headquarters_lng REAL,
  service_radius_km REAL,
  specializations TEXT,
  ambulance_count INTEGER DEFAULT 0,
  volunteer_count INTEGER DEFAULT 0,
  verified INTEGER NOT NULL DEFAULT 0,
  contact_name TEXT,
  contact_phone TEXT,
  contact_email TEXT
);

CREATE TABLE IF NOT EXISTS ngo_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ngo_id INTEGER NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  last_login TEXT,
  FOREIGN KEY (ngo_id) REFERENCES ngo_registrations(id)
);

CREATE TABLE IF NOT EXISTS district_officials (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  district_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  last_login TEXT
);

CREATE TABLE IF NOT EXISTS disaster_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  citizen_id INTEGER,
  reporter_contact TEXT,
  disaster_type TEXT NOT NULL,
  severity_level TEXT NOT NULL,
  location_lat REAL NOT NULL,
  location_lng REAL NOT NULL,
  description TEXT,
  media TEXT,
  affected_population INTEGER,
  status TEXT NOT NULL DEFAULT 'active',
  confirmation_count INTEGER NOT NULL DEFAULT 0,
  tracking_token TEXT NOT NULL UNIQUE,
  is_quick_sos INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY (citizen_id) REFERENCES citizens(id)
);

CREATE TABLE IF NOT EXISTS disaster_alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL,
  ngo_id INTEGER NOT NULL,
  distance_km REAL,
  status TEXT NOT NULL DEFAULT 'sent',
  sent_at TEXT,
  claimed_at TEXT,
  FOREIGN KEY (post_id) REFERENCES disaster_posts(id),
  FOREIGN KEY (ngo_id) REFERENCES ngo_registrations(id)
);

CREATE TABLE IF NOT EXISTS victim_triage_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL,
  victim_reference TEXT,
  severity TEXT NOT NULL CHECK (severity IN ('critical','moderate','minor')),
  estimated_lat REAL,
  estimated_lng REAL,
  detected_at TEXT,
  assigned_team_id INTEGER,
  FOREIGN KEY (post_id) REFERENCES disaster_posts(id)
);

CREATE TABLE IF NOT EXISTS dispatches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  alert_id INTEGER NOT NULL,
  ngo_id INTEGER NOT NULL,
  team_id INTEGER,
  responder_name TEXT,
  responder_verification_token TEXT UNIQUE,
  route_data TEXT,
  eta_minutes INTEGER,
  status TEXT NOT NULL DEFAULT 'en_route' CHECK (status IN ('en_route','on_scene','completed')),
  started_at TEXT,
  completed_at TEXT,
  FOREIGN KEY (alert_id) REFERENCES disaster_alerts(id),
  FOREIGN KEY (ngo_id) REFERENCES ngo_registrations(id)
);

CREATE TABLE IF NOT EXISTS team_live_status (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ngo_id INTEGER NOT NULL,
  current_lat REAL,
  current_lng REAL,
  status TEXT NOT NULL DEFAULT 'idle' CHECK (status IN ('idle','en_route','on_scene','returning')),
  current_load INTEGER DEFAULT 0,
  max_capacity INTEGER DEFAULT 0,
  updated_at TEXT,
  FOREIGN KEY (ngo_id) REFERENCES ngo_registrations(id)
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id TEXT NOT NULL,
  sender_type TEXT NOT NULL CHECK (sender_type IN ('citizen','ngo_user','ai_assistant')),
  sender_id TEXT,
  message_text TEXT,
  attached_media TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS media_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uploaded_by TEXT,
  file_type TEXT NOT NULL CHECK (file_type IN ('photo','video','audio')),
  storage_url TEXT,
  linked_to TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS broadcast_alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  incident_id INTEGER,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp','sms','push','email')),
  message_text TEXT,
  recipient_group TEXT,
  sent_at TEXT,
  FOREIGN KEY (incident_id) REFERENCES disaster_posts(id)
);

CREATE TABLE IF NOT EXISTS shelters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  location_lat REAL,
  location_lng REAL,
  capacity INTEGER DEFAULT 0,
  current_occupancy INTEGER DEFAULT 0,
  contact_phone TEXT,
  verified INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS emergency_contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  disaster_post_id INTEGER,
  contact_name TEXT,
  contact_method TEXT CHECK (contact_method IN ('phone','email')),
  contact_value TEXT,
  notified_at TEXT,
  FOREIGN KEY (disaster_post_id) REFERENCES disaster_posts(id)
);

CREATE TABLE IF NOT EXISTS report_confirmations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL,
  confirmer_ip_or_session TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (post_id) REFERENCES disaster_posts(id)
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('disaster_post','alert','dispatch','ngo_registration','broadcast')),
  entity_id INTEGER,
  action TEXT,
  actor_type TEXT CHECK (actor_type IN ('system','ngo','district_official')),
  actor_id INTEGER,
  notes TEXT,
  created_at TEXT NOT NULL
);

-- OTP codes for the email second factor / magic-code citizen login.
CREATE TABLE IF NOT EXISTS otp_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  purpose TEXT NOT NULL,          -- ngo_login | district_login | citizen_login
  identifier TEXT NOT NULL,       -- email (or role-key for ngo/district)
  code_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_alerts_post ON disaster_alerts(post_id);
CREATE INDEX IF NOT EXISTS idx_alerts_ngo ON disaster_alerts(ngo_id);
CREATE INDEX IF NOT EXISTS idx_posts_status ON disaster_posts(status);
CREATE INDEX IF NOT EXISTS idx_posts_token ON disaster_posts(tracking_token);
CREATE INDEX IF NOT EXISTS idx_confirmations_post ON report_confirmations(post_id);
CREATE INDEX IF NOT EXISTS idx_chat_conversation ON chat_messages(conversation_id);