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

// Find a seeded district official email.
const d = await db.execute('SELECT email FROM district_officials LIMIT 1');
const email = d.rows[0].email;
console.log('district email:', email);

const login = await j('POST', '/api/auth/district/login', { email, password: 'official@123', skipOtp: true });
console.log('LOGIN status:', login.status, login.body.token ? 'token OK' : JSON.stringify(login.body));
const token = login.body.token;

const overview = await j('GET', '/api/district/overview', null, token);
console.log('OVERVIEW:', JSON.stringify(overview.body));

const ngos = await j('GET', '/api/district/ngos', null, token);
console.log('NGO QUEUE status:', ngos.status, typeof ngos.body, Array.isArray(ngos.body) ? ngos.body.length : JSON.stringify(ngos.body));
console.log('NGO QUEUE (pending first):', Array.isArray(ngos.body) ? JSON.stringify(ngos.body.slice(0, 2)) : 'N/A');

// Register a fresh unverified NGO to test the approval queue + verify + reject.
const ngoReg = await j('POST', '/api/auth/ngo/register', {
  name: 'District Smoke NGO', type: 'ngo', email: `smoke-ngo-${Date.now()}@example.com`,
  password: 'Pass@123', headquarters_lat: 21.15, headquarters_lng: 79.08, service_radius_km: 12,
  specializations: ['flood_rescue', 'medical_aid'], contact_phone: '+91-9000000000',
});
console.log('NGO REGISTER status:', ngoReg.status, JSON.stringify(ngoReg.body));
const newNgoId = ngoReg.body.id;

const queueAfter = await j('GET', '/api/district/ngos', null, token);
const fresh = queueAfter.body.find((n) => n.id === newNgoId);
console.log('FRESH NGO in queue, verified =', fresh ? fresh.verified : 'MISSING');

const verifyRes = await j('POST', `/api/district/ngos/${newNgoId}/verify`, { verified: true }, token);
console.log('VERIFY NGO:', verifyRes.status, JSON.stringify(verifyRes.body));

const rejectRes = await j('POST', `/api/district/ngos/${newNgoId}/reject`, {}, token);
console.log('REJECT NGO:', rejectRes.status, JSON.stringify(rejectRes.body));

// Shelter occupancy update.
const shelters = await db.execute('SELECT id, name FROM shelters LIMIT 1');
const shelterId = shelters.rows[0].id;
const shelterUpd = await j('PATCH', `/api/district/shelters/${shelterId}`, { current_occupancy: 410 }, token);
console.log('SHELTER UPDATE:', shelterUpd.status, JSON.stringify({ name: shelterUpd.body.name, current_occupancy: shelterUpd.body.current_occupancy, capacity: shelterUpd.body.capacity }));

// Broadcast create.
const bcast = await j('POST', '/api/district/broadcasts', {
  channel: 'sms', message_text: 'Cyclone alert: secure loose items and move to high ground.', recipient_group: 'north_zone',
}, token);
console.log('BROADCAST:', bcast.status, JSON.stringify(bcast.body));

const broadcasts = await j('GET', '/api/district/broadcasts', null, token);
console.log('BROADCAST LIST count:', broadcasts.body.length, 'latest:', JSON.stringify(broadcasts.body[0]));

const audit = await j('GET', '/api/district/audit-log', null, token);
console.log('AUDIT recent actions:', audit.body.slice(0, 6).map((a) => a.action).join(', '));
process.exit(0);
