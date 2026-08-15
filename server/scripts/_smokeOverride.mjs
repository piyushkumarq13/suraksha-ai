import 'dotenv/config';
import { db } from '../models/db.js';

const BASE = 'http://localhost:4099';
async function j(verb, path, body, token) {
  const res = await fetch(`${BASE}${path}`, {
    method: verb,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
}

const d = await db.execute('SELECT email FROM district_officials LIMIT 1');
const login = await j('POST', '/api/auth/district/login', { email: d.rows[0].email, password: 'official@123', skipOtp: true });
const token = login.body.token;

// Create an anonymous report to generate a sent alert.
const rep = await fetch(`${BASE}/api/disasters/voice`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ transcript: 'fire near the market, help', language: 'en', lat: 13.08, lng: 80.27, session_id: 'smoke-override' }),
}).then((r) => r.json());
console.log('REPORT created, post', rep.post_id, 'alerts:', rep.alerts_dispatched.length);

const alertRow = await db.execute(
  `SELECT a.id, a.status, a.ngo_id FROM disaster_alerts a WHERE a.post_id = ? AND a.status = 'sent' ORDER BY a.id DESC LIMIT 1`,
  [rep.post_id]
);
console.log('SENT alert:', JSON.stringify(alertRow.rows[0]));
const alertId = alertRow.rows[0]?.id;
const ngoRow = await db.execute('SELECT id, name FROM ngo_registrations WHERE verified = 1 LIMIT 1');
const ngo = ngoRow.rows[0];
console.log('target NGO:', ngo.name, ngo.id);

if (alertId) {
  const over = await j('POST', `/api/district/alerts/${alertId}/dispatch`, { ngo_id: ngo.id }, token);
  console.log('OVERRIDE status:', over.status, JSON.stringify(over.body));

  const check = await db.execute('SELECT ngo_id, status FROM disaster_alerts WHERE id = ?', [alertId]);
  console.log('ALERT after override:', JSON.stringify(check.rows[0]));

  const audit = await db.execute("SELECT action, notes FROM audit_log WHERE entity_id = ? AND action = 'dispatch_override' ORDER BY id DESC LIMIT 1", [alertId]);
  console.log('AUDIT:', JSON.stringify(audit.rows[0]));

  const dupe = await j('POST', `/api/district/alerts/${alertId}/dispatch`, { ngo_id: ngo.id }, token);
  console.log('OVERRIDE on claimed (should fail):', dupe.status, JSON.stringify(dupe.body));
}
process.exit(0);
