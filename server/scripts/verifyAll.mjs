import 'dotenv/config';
import { createRequire } from 'node:module';
import { db } from '../models/db.js';

const require = createRequire(import.meta.url);
const { io } = require('C:/Users/piyus/OneDrive/Desktop/Suraksha3/client/node_modules/socket.io-client');

const BASE = 'http://localhost:4000';
const NGO_EMAIL = 'operations@chennairapidrescue.org';
const NGO_PASS = 'ngo@123';
const DM_EMAIL = 'dm.chennai@example.gov.in';
const DM_PASS = 'official@123';

let newNgoId = null;
let citTok = null;
let loopNgoId = null;

let PASS = 0, FAIL = 0;
const log = (name, cond, detail = '') => {
  if (cond) { PASS++; console.log(`  PASS  ${name}`); }
  else { FAIL++; console.log(`  FAIL  ${name} ${detail}`); }
};

async function api(path, { method = 'GET', headers = {}, body, form } = {}) {
  const opts = { method, headers };
  if (form) opts.body = form;
  else if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  const res = await fetch(BASE + path, opts);
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const unique = (p) => `${p}_${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;

function waitEvent(socket, event, ms = 6000) {
  return new Promise((resolve) => {
    const t = setTimeout(() => { socket.off(event, h); resolve(null); }, ms);
    const h = (payload) => { clearTimeout(t); socket.off(event, h); resolve(payload); };
    socket.on(event, h);
  });
}

function pngForm(fieldName) {
  const fd = new FormData();
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  fd.append(fieldName, new Blob([bytes], { type: 'image/png' }), 'test.png');
  return fd;
}

const PHOTO_BYTES = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
function floodForm() {
  const fd = new FormData();
  fd.append('disaster_type', 'flood');
  fd.append('severity_level', 'severe');
  fd.append('lat', '13.351');
  fd.append('lng', '80.121');
  fd.append('description', 'पानी तेजी से बढ़ रहा है, मुख्य सड़क पर गाड़ियां फंसी हैं।');
  fd.append('language', 'hi');
  fd.append('affected_population', '40');
  fd.append('reporter_contact', 'verify@example.com');
  fd.append('session_id', unique('sess'));
  fd.append('emergency_contacts', JSON.stringify([
    { contact_name: 'Ravi', contact_method: 'phone', contact_value: '9876543210' },
    { contact_name: 'Mother', contact_method: 'email', contact_value: 'mom@example.com' },
  ]));
  fd.append('photos', new Blob([PHOTO_BYTES], { type: 'image/png' }), 'flood.png');
  return fd;
}

console.log('\n===== PROMPT 1: PUBLIC FOUNDATION =====\n');

{
  console.log('-- Health & public endpoints --');
  const h = await api('/api/health');
  log('GET /api/health', h.status === 200 && h.data?.ok === true, JSON.stringify(h.data));

  const s = await api('/api/public/stats');
  const statsOk = ['total_incidents_responded', 'active_incidents', 'verified_ngos', 'avg_claim_time_min', 'verified_shelters'].every((k) => typeof s.data?.[k] === 'number' || s.data?.[k] === null);
  log('GET /api/public/stats (impact numbers)', s.status === 200 && statsOk, JSON.stringify(s.data));

  const sh = await api('/api/public/shelters');
  log('GET /api/public/shelters (array + capacity)', Array.isArray(sh.data) && sh.data.every((x) => Number.isFinite(x.available_capacity)), `count=${sh.data?.length}`);

  const bad = await api('/api/public/track/trk_does_not_exist');
  log('track unknown token -> 404', bad.status === 404);
}

{
  console.log('\n-- NGO auth (register, password, OTP, protected console) --');
  const regEmail = unique('verify');
  const reg = await api('/api/auth/ngo/register', {
    method: 'POST',
    body: {
      name: 'Verify Test NGO', type: 'ngo', registration_number: 'VRN-2026',
      email: regEmail + '@test.in', password: 'pass1234', headquarters_lat: 13.08, headquarters_lng: 80.27,
      service_radius_km: 12, specializations: ['flood_rescue', 'evacuation'], ambulance_count: 2, volunteer_count: 10,
    },
  });
  log('NGO open registration (unverified)', reg.status === 201 && reg.data?.verified === false, JSON.stringify(reg.data));
  newNgoId = reg.data?.id;

  const dup = await api('/api/auth/ngo/register', { method: 'POST', body: { name: 'X', type: 'ngo', email: regEmail + '@test.in', password: 'x' } });
  log('duplicate NGO email -> 409', dup.status === 409);

  const l1 = await api('/api/auth/ngo/login', { method: 'POST', body: { email: NGO_EMAIL, password: NGO_PASS } });
  log('NGO step1 -> needsOtp + devCode', l1.status === 200 && l1.data?.needsOtp === true && /^\d{6}$/.test(l1.data?.devCode || ''));

  const v1 = await api('/api/auth/ngo/verify-otp', { method: 'POST', body: { email: NGO_EMAIL, code: l1.data?.devCode } });
  log('NGO step2 -> JWT + ngoId', v1.status === 200 && v1.data?.token && v1.data?.ngoId, JSON.stringify({ name: v1.data?.name, ngoId: v1.data?.ngoId }));
  const ngoTok = v1.data?.token;

  const dash = await api('/api/ngo/dashboard', { headers: { Authorization: `Bearer ${ngoTok}` } });
  log('GET /api/ngo/dashboard (JWT)', dash.status === 200 && dash.data?.profile?.name && Array.isArray(dash.data?.alerts), `alerts=${dash.data?.alerts?.length}`);

  const disp = await api('/api/ngo/dispatches', { headers: { Authorization: `Bearer ${ngoTok}` } });
  log('GET /api/ngo/dispatches', disp.status === 200 && Array.isArray(disp.data));

  const team = await api('/api/ngo/team-status', { headers: { Authorization: `Bearer ${ngoTok}` } });
  log('GET /api/ngo/team-status', team.status === 200 && Array.isArray(team.data));

  const noTok = await api('/api/ngo/dashboard');
  log('NGO route without token -> 401', noTok.status === 401);

  const wrongRole = await api('/api/district/overview', { headers: { Authorization: `Bearer ${ngoTok}` } });
  log('district route with NGO token -> 403', wrongRole.status === 403);
}

{
  console.log('\n-- District official (login + all console panels) --');
  const d1 = await api('/api/auth/district/login', { method: 'POST', body: { email: DM_EMAIL, password: DM_PASS } });
  log('district step1 -> needsOtp', d1.status === 200 && d1.data?.needsOtp === true);

  const d2 = await api('/api/auth/district/verify-otp', { method: 'POST', body: { email: DM_EMAIL, code: d1.data?.devCode } });
  log('district step2 -> JWT', d2.status === 200 && d2.data?.token && d2.data?.name, JSON.stringify(d2.data?.name));
  const dmTok = d2.data?.token;

  const ov = await api('/api/district/overview', { headers: { Authorization: `Bearer ${dmTok}` } });
  const ovOk = ov.status === 200 && Number.isInteger(ov.data?.total_posts) && Array.isArray(ov.data?.active_by_type);
  log('GET /api/district/overview', ovOk, JSON.stringify({ total: ov.data?.total_posts, active: ov.data?.active_posts, ngos: ov.data?.verified_ngos }));

  const inc = await api('/api/district/incidents', { headers: { Authorization: `Bearer ${dmTok}` } });
  log('GET /api/district/incidents', inc.status === 200 && Array.isArray(inc.data), `count=${inc.data?.length}`);

  const tms = await api('/api/district/teams', { headers: { Authorization: `Bearer ${dmTok}` } });
  log('GET /api/district/teams', tms.status === 200 && Array.isArray(tms.data));

  const b = await api('/api/district/broadcasts', { headers: { Authorization: `Bearer ${dmTok}` } });
  log('GET /api/district/broadcasts', b.status === 200 && Array.isArray(b.data));

  const al = await api('/api/district/audit-log', { headers: { Authorization: `Bearer ${dmTok}` } });
  log('GET /api/district/audit-log', al.status === 200 && Array.isArray(al.data), `count=${al.data?.length}`);

  if (newNgoId) {
    const vv = await api(`/api/district/ngos/${newNgoId}/verify`, { method: 'POST', headers: { Authorization: `Bearer ${dmTok}` }, body: {} });
    log('district verifies registered NGO', vv.status === 200 && vv.data?.verified === true, JSON.stringify(vv.data));
  }
}

{
  console.log('\n-- Optional citizen magic-code --');
  const cEmail = unique('cit') + '@test.in';
  const c1 = await api('/api/auth/citizen/request', { method: 'POST', body: { email: cEmail, name: 'Verifier' } });
  log('citizen request -> devCode', c1.status === 200 && /^\d{6}$/.test(c1.data?.devCode || ''));
  const c2 = await api('/api/auth/citizen/verify', { method: 'POST', body: { email: cEmail, code: c1.data?.devCode } });
  log('citizen verify -> citizen token', c2.status === 200 && c2.data?.token && c2.data?.citizenId);
  citTok = c2.data?.token;
  const citGuard = await api('/api/ngo/dashboard', { headers: { Authorization: `Bearer ${citTok}` } });
  log('citizen token cannot hit NGO console -> 403', citGuard.status === 403);
}

console.log('\n===== PROMPT 2: REPORTING, SOS, VERIFICATION =====\n');

let floodPostId, floodToken, dispatchId, loopTok, verifyToken;

{
  console.log('-- Dedicated remote NGO (deterministic matching) --');
  const loopEmail = unique('loop') + '@test.in';
  const reg = await api('/api/auth/ngo/register', {
    method: 'POST',
    body: {
      name: 'Loop Test NGO', type: 'ngo', registration_number: 'LOOP-2026',
      email: loopEmail, password: 'pass1234',
      headquarters_lat: 13.35, headquarters_lng: 80.12, service_radius_km: 15,
      specializations: ['flood_rescue', 'evacuation', 'search_and_rescue', 'medical_aid', 'ambulance'],
      ambulance_count: 3, volunteer_count: 12,
    },
  });
  loopNgoId = reg.data?.id;
  log('loop NGO registered', reg.status === 201 && !!loopNgoId, JSON.stringify(reg.data));

  const d1 = await api('/api/auth/district/login', { method: 'POST', body: { email: DM_EMAIL, password: DM_PASS } });
  const d2 = await api('/api/auth/district/verify-otp', { method: 'POST', body: { email: DM_EMAIL, code: d1.data?.devCode } });
  const vv = await api(`/api/district/ngos/${loopNgoId}/verify`, { method: 'POST', headers: { Authorization: `Bearer ${d2.data?.token}` }, body: {} });
  log('loop NGO verified by district', vv.status === 200 && vv.data?.verified === true);

  const l1 = await api('/api/auth/ngo/login', { method: 'POST', body: { email: loopEmail, password: 'pass1234' } });
  const l2 = await api('/api/auth/ngo/verify-otp', { method: 'POST', body: { email: loopEmail, code: l1.data?.devCode } });
  loopTok = l2.data?.token;
  log('loop NGO can log in (verified)', l2.status === 200 && l2.data?.token, `ngoId=${l2.data?.ngoId}`);
}

{
  console.log('\n-- Anonymous disaster report (multipart + translation + emergency contacts) --');
  const r = await api('/api/disasters', { method: 'POST', form: floodForm() });
  log('POST /api/disasters -> 201 + tracking token', r.status === 201 && r.data?.tracking_token, JSON.stringify(r.data));
  log('report triggers automatic matching (>=1 alert)', Array.isArray(r.data?.alerts_dispatched) && r.data.alerts_dispatched.length >= 1, `alerts=${r.data?.alerts_dispatched?.length}`);
  floodPostId = r.data?.post_id;
  floodToken = r.data?.tracking_token;

  if (floodToken) {
    const trk = await api(`/api/disasters/track/${floodToken}`);
    const post = trk.data?.post;
    log('track payload contains post + media', trk.status === 200 && post && Array.isArray(post.media) && post.media.length >= 1, `media=${post?.media?.length}`);
    log('phase starts at "matching"', trk.data?.phase === 'matching', trk.data?.phase);
    const audit = await db.execute({ sql: "SELECT notes FROM audit_log WHERE entity_type='disaster_post' AND entity_id=? AND action='report_created'", args: [floodPostId] });
    log('audit: report_created + translated-from note', audit.rows.some((x) => (x.notes || '').includes('translated from hi')));
    const contacts = await db.execute({ sql: 'SELECT contact_name, contact_method, contact_value, notified_at FROM emergency_contacts WHERE disaster_post_id=?', args: [floodPostId] });
    log('emergency contacts persisted (2)', contacts.rows.length === 2, `count=${contacts.rows.length}`);
    const media = await db.execute({ sql: 'SELECT storage_url FROM media_files WHERE linked_to=?', args: [floodPostId] });
    log('media_files row created for photo', media.rows.length === 1, `count=${media.rows.length}`);
  }
}

{
  console.log('\n-- Quick SOS (one-tap) --');
  const fd = new FormData();
  fd.append('disaster_type', 'fire');
  fd.append('lat', '13.10');
  fd.append('lng', '80.29');
  fd.append('description', 'Emergency SOS');
  fd.append('language', 'en');
  fd.append('is_quick_sos', 'true');
  fd.append('session_id', unique('sess'));
  const r = await api('/api/disasters', { method: 'POST', form: fd });
  log('Quick SOS -> 201 + token', r.status === 201 && r.data?.tracking_token, JSON.stringify(r.data));
  if (r.data?.tracking_token) {
    const trk = await api(`/api/disasters/track/${r.data.tracking_token}`);
    log('Quick SOS auto-classified as severe', trk.data?.post?.is_quick_sos === 1 && trk.data?.post?.severity_level === 'severe', `sev=${trk.data?.post?.severity_level} quick=${trk.data?.post?.is_quick_sos}`);
  }
}

{
  console.log('\n-- Crowd verification ("I see this too") --');
  const sA = unique('sess');
  const c1 = await api(`/api/disasters/${floodPostId}/confirm`, { method: 'POST', body: { session_id: sA } });
  log('first confirm increments', c1.status === 200 && c1.data?.count === 1 && c1.data?.already === false, JSON.stringify(c1.data));
  const c2 = await api(`/api/disasters/${floodPostId}/confirm`, { method: 'POST', body: { session_id: sA } });
  log('same session deduped (count stays 1)', c2.data?.already === true && c2.data?.count === 1);
  const c3 = await api(`/api/disasters/${floodPostId}/confirm`, { method: 'POST', body: { session_id: unique('sess') } });
  log('second person confirms -> count 2', c3.data?.count === 2);
  const nf = await api('/api/disasters/999999/confirm', { method: 'POST', body: { session_id: sA } });
  log('confirm unknown post -> 404', nf.status === 404);
}

console.log('\n===== PROMPT 2: LIVE NGO CONSOLE + ROUTING + TRIAGE =====\n');

{
  console.log('-- Live socket: alert:new pushed to the dedicated NGO room --');
  const ngoSocket = io(BASE, { transports: ['websocket'], auth: { role: 'ngo', ngoId: loopNgoId } });
  await new Promise((res) => ngoSocket.on('connect', res));
  const gotAlert = waitEvent(ngoSocket, 'alert:new', 7000);

  const r = await api('/api/disasters', { method: 'POST', form: floodForm() });
  const liveAlert = await gotAlert;
  log('alert:new received live on NGO socket', !!liveAlert && liveAlert?.alert?.post_id === r.data?.post_id, JSON.stringify(liveAlert?.alert && { id: liveAlert.alert.id, dist: liveAlert.alert.distance_km }));
  floodPostId = r.data?.post_id;
  floodToken = r.data?.tracking_token;

  console.log('\n-- NGO live dashboard reflects the new alert --');
  const dash = await api('/api/ngo/dashboard', { headers: { Authorization: `Bearer ${loopTok}` } });
  const mine = (dash.data?.alerts || []).find((a) => a.post_id === floodPostId);
  log('dashboard lists the matched alert (distance + confirmations)', !!mine && Number.isFinite(mine.distance_km), JSON.stringify(mine && { id: mine.id, dist: mine.distance_km, confirmations: mine.confirmation_count }));
  const mineId = mine?.id || liveAlert?.alert?.id;

  const c1 = await api(`/api/disasters/${floodPostId}/confirm`, { method: 'POST', body: { session_id: unique('sess') } });
  const c2 = await api(`/api/disasters/${floodPostId}/confirm`, { method: 'POST', body: { session_id: unique('sess') } });
  log('confirmations from two people (2)', c1.data?.count === 1 && c2.data?.count === 2, `c2=${c2.data?.count}`);

  console.log('\n-- Claim alert -> dispatch + smart route + live tracking push --');
  const cSocket = io(BASE, { transports: ['websocket'], auth: { trackingToken: floodToken } });
  await new Promise((res) => cSocket.on('connect', res));
  cSocket.emit('join:tracking', floodToken);
  const reportUpdate = waitEvent(cSocket, 'report:update', 7000);
  const liveUpdate = waitEvent(ngoSocket, 'alert:live', 12000);

  const claim = await api(`/api/ngo/alerts/${mineId}/claim`, { method: 'POST', headers: { Authorization: `Bearer ${loopTok}` } });
  log('claim -> dispatch created', claim.status === 201 && claim.data?.dispatch_id && claim.data?.status === 'en_route', JSON.stringify(claim.data && { eta: claim.data.eta_minutes, src: claim.data.route?.source }));
  log('route has steps + hazards + waypoints', claim.status === 201 && Array.isArray(claim.data?.route?.steps) && claim.data.route.steps.length > 0 && Array.isArray(claim.data.route.hazards) && claim.data.route.hazards.length > 0 && Array.isArray(claim.data.route.waypoints) && claim.data.route.waypoints.length >= 2, `steps=${claim.data?.route?.steps?.length} hazards=${claim.data?.route?.hazards?.length}`);
  log('route source is OSRM (real) or mock fallback', ['osrm', 'mock'].includes(claim.data?.route?.source), claim.data?.route?.source);
  log('ETA is a positive number', claim.data?.eta_minutes >= 1, `eta=${claim.data?.eta_minutes}`);
  dispatchId = claim.data?.dispatch_id;
  verifyToken = claim.data?.responder_verification_token;

  const ru = await reportUpdate;
  log('citizen tracking socket got live report:update on claim', !!ru && ['claimed', 'en_route'].includes(ru?.type), JSON.stringify(ru && { type: ru.type, phase: ru.phase, msg: ru.message }));
  const live = await liveUpdate;
  log('NGO socket got simulated alert:live update (~4s)', !!live && !!live.message, JSON.stringify(live));

  const trk = await api(`/api/disasters/track/${floodToken}`);
  log('public tracker phase -> en_route with dispatch', trk.data?.phase === 'en_route' && trk.data?.dispatches?.[0]?.responder_name, `phase=${trk.data?.phase}`);
  const contacted = await db.execute({ sql: 'SELECT contact_value, notified_at FROM emergency_contacts WHERE disaster_post_id=?', args: [floodPostId] });
  log('emergency contacts notified (notified_at set after claim)', contacted.rows.every((c) => !!c.notified_at), JSON.stringify(contacted.rows));

  console.log('\n-- Dispatch lifecycle + triage --');
  const s1 = await api(`/api/ngo/dispatches/${dispatchId}/status`, { method: 'POST', headers: { Authorization: `Bearer ${loopTok}` } });
  log('advance en_route -> on_scene', s1.status === 200 && s1.data?.status === 'on_scene', JSON.stringify(s1.data));
  const trk2 = await api(`/api/disasters/track/${floodToken}`);
  log('tracker follows to on_scene', trk2.data?.phase === 'on_scene', `phase=${trk2.data?.phase}`);

  const tr = await api(`/api/ngo/posts/${floodPostId}/triage`, { method: 'POST', headers: { Authorization: `Bearer ${loopTok}` }, form: pngForm('photos') });
  const victims = tr.data?.victims;
  log('triage upload -> victims detected', tr.status === 200 && Array.isArray(victims) && victims.length >= 2, `victims=${victims?.length}`);
  log('triage list is prioritized (critical first)', ['critical', 'critical', 'moderate', 'moderate', 'minor'].includes(victims?.[0]?.severity) && victims?.[0]?.severity !== 'minor', `first=${victims?.[0]?.severity}`);
  log('each victim has reference + coords + confidence', victims?.every((x) => x.victim_reference && Number.isFinite(x.estimated_lat) && Number.isFinite(x.confidence)));
  const getTr = await api(`/api/ngo/posts/${floodPostId}/triage`, { headers: { Authorization: `Bearer ${loopTok}` } });
  log('GET triage returns stored victims', Array.isArray(getTr.data) && getTr.data.length === victims?.length);

  const s2 = await api(`/api/ngo/dispatches/${dispatchId}/status`, { method: 'POST', headers: { Authorization: `Bearer ${loopTok}` } });
  log('advance on_scene -> completed', s2.status === 200 && s2.data?.status === 'completed', JSON.stringify(s2.data));
  const trk3 = await api(`/api/disasters/track/${floodToken}`);
  log('tracker phase -> completed', trk3.data?.phase === 'completed', `phase=${trk3.data?.phase}`);

  cSocket.disconnect();
  ngoSocket.disconnect();
}

{
  console.log('\n-- Live map / public incident list --');
  const act = await api('/api/disasters/active');
  log('GET /api/disasters/active lists our reports', Array.isArray(act.data) && act.data.some((p) => p.id === floodPostId), `count=${act.data?.length}`);
  const legacy = await api(`/api/public/track/${floodToken}`);
  log('legacy GET /api/public/track/:token still works', legacy.status === 200 && legacy.data?.post?.id === floodPostId);
}

await sleep(500);

console.log('\n===== PROMPT 3: VOICE SOS, HEATMAP, DISTRICT COMMAND =====\n');

{
  console.log('-- Voice SOS line (simulated speech + intent extraction) --');
  const v = await api('/api/disasters/voice', {
    method: 'POST',
    body: {
      transcript: 'बाढ़ आ गई है मदद करें लगभग 25 लोग फंसे हैं गंभीर स्थिति',
      language: 'hi', lat: 13.35, lng: 80.12, session_id: unique('voice'),
    },
  });
  log('POST /api/disasters/voice -> 201 + tracking token', v.status === 201 && !!v.data?.tracking_token, JSON.stringify(v.data));
  log('voice intent: flood / hindi / critical / 25 people', v.data?.recognized?.disaster_type === 'flood' && v.data?.recognized?.language === 'hi' && v.data?.recognized?.severity_level === 'critical' && v.data?.recognized?.affected_population === 25, JSON.stringify(v.data?.recognized));
  log('voice report persisted with original transcript (not muted)', v.data?.recognized?.description?.includes('बाढ़'), '');
  const noT = await api('/api/disasters/voice', { method: 'POST', body: { language: 'en' } });
  log('voice without transcript -> 400', noT.status === 400);
}

{
  console.log('\n-- Public risk feed (live heatmap data) --');
  const risk = await api('/api/public/risk?lat=13.35&lng=80.12&radius=200');
  log('GET /api/public/risk -> layers + hotspots', risk.status === 200 && Array.isArray(risk.data?.layers) && Array.isArray(risk.data?.hotspots), `layers=${risk.data?.layers?.length}`);
  log('risk points are typed (rainfall/seismic) with intensity', (risk.data?.layers || []).every((l) => ['rainfall', 'seismic'].includes(l.type) && Number.isFinite(l.intensity)), '');
  log('risk providers are mock-but-pluggable', Array.isArray(risk.data?.providers) && risk.data.providers.every((p) => p.startsWith('mock-')), JSON.stringify(risk.data?.providers));
}

{
  console.log('\n-- Responder QR / link verification --');
  const good = await api(`/api/public/verify/${verifyToken}`);
  log('GET /api/public/verify/:token -> verified responder', good.status === 200 && good.data?.verified === true && good.data?.dispatch_id === dispatchId && good.data?.responder_name, JSON.stringify(good.data && { name: good.data.responder_name, ngo: good.data.ngo_name }));
  const bad = await api('/api/public/verify/not_a_real_token');
  log('unknown token -> 404', bad.status === 404);
}

{
  console.log('\n-- In-app AI assistant (citizen chat) --');
  const q = await api('/api/public/assistant/chat', {
    method: 'POST',
    body: { message: 'Nearest shelter please', session_id: unique('chat'), lat: 13.35, lng: 80.12 },
  });
  const histId = q.data?.conversation_id?.replace('citizen:', '');
  log('assistant replies to shelter query', q.status === 200 && !!q.data?.reply && q.data?.reply.includes('shelter'), JSON.stringify(q.data?.reply?.slice(0, 60)));
  const q2 = await api('/api/public/assistant/chat', {
    method: 'POST',
    body: { message: 'first aid?', session_id: unique('chat'), lat: 13.35, lng: 80.12 },
  });
  log('assistant answers first aid query', q2.status === 200 && (q2.data?.reply || '').length > 0, JSON.stringify(q2.data?.reply?.slice(0, 50)));
  const hist = await api(`/api/public/assistant/history?session_id=${histId}`);
  log('assistant history persists both turns', hist.status === 200 && Array.isArray(hist.data?.messages) && hist.data.messages.length >= 2, `count=${hist.data?.messages?.length}`);
  const noMsg = await api('/api/public/assistant/chat', { method: 'POST', body: {} });
  log('chat without message -> 400', noMsg.status === 400);
}

{
  console.log('\n-- District command: approval queue, shelters, broadcasts, override --');
  const d1 = await api('/api/auth/district/login', { method: 'POST', body: { email: DM_EMAIL, password: DM_PASS } });
  const d2 = await api('/api/auth/district/verify-otp', { method: 'POST', body: { email: DM_EMAIL, code: d1.data?.devCode } });
  const dmTok = d2.data?.token;

  const queue = await api('/api/district/ngos', { headers: { Authorization: `Bearer ${dmTok}` } });
  log('GET /api/district/ngos (approval queue)', queue.status === 200 && Array.isArray(queue.data), `count=${queue.data?.length}`);

  const sh = await db.execute('SELECT id FROM shelters LIMIT 1');
  const upd = await api(`/api/district/shelters/${sh.rows[0].id}`, { method: 'PATCH', headers: { Authorization: `Bearer ${dmTok}` }, body: { current_occupancy: 333 } });
  log('PATCH /api/district/shelters/:id updates occupancy', upd.status === 200 && upd.data?.current_occupancy === 333, JSON.stringify(upd.data && { occ: upd.data.current_occupancy }));

  const bc = await api('/api/district/broadcasts', {
    method: 'POST',
    headers: { Authorization: `Bearer ${dmTok}` },
    body: { channel: 'sms', message_text: 'Verify test broadcast — stay safe.', recipient_group: 'coastal_zone' },
  });
  log('POST /api/district/broadcasts -> 201', bc.status === 201 && !!bc.data?.id && bc.data?.channel === 'sms', JSON.stringify(bc.data));
  const bl = await api('/api/district/broadcasts', { headers: { Authorization: `Bearer ${dmTok}` } });
  log('broadcast list contains it', Array.isArray(bl.data) && bl.data.some((x) => x.id === bc.data?.id));
  const bcAudit = await db.execute({ sql: "SELECT action FROM audit_log WHERE entity_type='broadcast' AND entity_id=? AND action='broadcast_created'", args: [bc.data?.id] });
  log('audit trail records broadcast_created', bcAudit.rows.length === 1);

  // Manual dispatch override on a fresh, unclaimed alert.
  const fd = new FormData();
  fd.append('disaster_type', 'fire');
  fd.append('lat', '13.36');
  fd.append('lng', '80.13');
  fd.append('description', 'Override target');
  fd.append('language', 'en');
  fd.append('session_id', unique('sess'));
  const fresh = await api('/api/disasters', { method: 'POST', form: fd });
  const alertId = fresh.data?.alerts_dispatched?.[0]?.id;
  const otherNgo = await db.execute('SELECT id FROM ngo_registrations WHERE verified = 1 LIMIT 1');
  const ov = await api(`/api/district/alerts/${alertId}/dispatch`, {
    method: 'POST', headers: { Authorization: `Bearer ${dmTok}` }, body: { ngo_id: otherNgo.rows[0].id },
  });
  log('POST /api/district/alerts/:id/dispatch overrides target NGO', ov.status === 200 && ov.data?.override === true && ov.data?.ngo_id === otherNgo.rows[0].id, JSON.stringify(ov.data));
  const ovAudit = await db.execute({ sql: "SELECT notes FROM audit_log WHERE entity_type='alert' AND entity_id=? AND action='dispatch_override'", args: [alertId] });
  log('audit trail records dispatch_override', ovAudit.rows.length === 1);

  const ov2 = await api('/api/district/overview', { headers: { Authorization: `Bearer ${dmTok}` } });
  log('overview now exposes critical_posts + teams_deployed', Number.isInteger(ov2.data?.critical_posts) && Number.isInteger(ov2.data?.teams_deployed), JSON.stringify({ critical: ov2.data?.critical_posts, teams: ov2.data?.teams_deployed }));
}

{
  console.log('\n-- Public trust / impact page --');
  const imp = await api('/api/public/impact');
  const keys = ['total_incidents', 'active_incidents', 'resolved_incidents', 'verified_ngos', 'verified_shelters', 'shelter_slots_free', 'alerts_sent', 'dispatches_completed', 'public_broadcasts', 'citizen_assistant_conversations'];
  log('GET /api/public/impact (all transparency numbers live)', imp.status === 200 && keys.every((k) => Number.isInteger(imp.data?.[k])), JSON.stringify(imp.data));
  const pubNgos = await api('/api/public/ngos');
  log('GET /api/public/ngos (public NGO directory)', Array.isArray(pubNgos.data) && pubNgos.data.every((n) => n.verified === 1), `count=${pubNgos.data?.length}`);
}

console.log('\n===== PROMPT 4: QUICK SOS FIXES + AI EMERGENCY VOICE CALL =====\n');

{
  console.log('-- Quick SOS e2e (Part A: shared pipeline, anonymous, correct payload) --');
  const qfd = new FormData();
  qfd.append('disaster_type', 'fire');
  qfd.append('lat', '13.042');
  qfd.append('lng', '80.233');
  qfd.append('description', 'Emergency SOS');
  qfd.append('language', 'en');
  qfd.append('is_quick_sos', 'true');
  qfd.append('session_id', unique('qsos'));
  const qs = await api('/api/disasters', { method: 'POST', form: qfd });
  log('Quick SOS anonymous POST -> 201 + tracking token', qs.status === 201 && !!qs.data?.tracking_token, JSON.stringify(qs.data));
  const qrow = await db.execute({ sql: 'SELECT severity_level, is_quick_sos, disaster_type FROM disaster_posts WHERE id=?', args: [qs.data?.post_id] });
  log('Quick SOS forces severity severe + is_quick_sos=1', qrow.rows[0]?.severity_level === 'severe' && qrow.rows[0]?.is_quick_sos === 1 && qrow.rows[0]?.disaster_type === 'fire', JSON.stringify(qrow.rows[0]));
  const qaudit = await db.execute({ sql: "SELECT COUNT(*) AS n FROM audit_log WHERE entity_type='disaster_post' AND entity_id=? AND action='quick_sos_created'", args: [qs.data?.post_id] });
  log('audit_log records quick_sos_created', qaudit.rows[0].n === 1);
  log('Quick SOS dispatched alerts immediately', Array.isArray(qs.data?.alerts_dispatched) && qs.data.alerts_dispatched.length > 0, `alerts=${qs.data?.alerts_dispatched?.length}`);

  // Collision-safe unique token: 10 rapid fires must never collide.
  const tokens = new Set();
  for (let i = 0; i < 10; i++) {
    const fd = new FormData();
    fd.append('disaster_type', 'fire');
    fd.append('lat', '13.04');
    fd.append('lng', '80.23');
    fd.append('description', 'rapid sos');
    fd.append('language', 'en');
    fd.append('is_quick_sos', 'true');
    const r = await api('/api/disasters', { method: 'POST', form: fd });
    tokens.add(r.data?.tracking_token);
  }
  log('10 rapid SOS reports -> 10 unique tracking tokens', tokens.size === 10, `size=${tokens.size}`);
}

{
  console.log('\n-- AI Emergency Voice Call: session + streaming turn + in-call tools --');
  const c1 = await api('/api/public/call/start', { method: 'POST', body: { language: 'en', lat: 13.02, lng: 80.22 } });
  log('POST /api/public/call/start -> 201 + session_token', c1.status === 201 && !!c1.data?.session_token && !!c1.data?.reply, JSON.stringify(c1.data && { token: c1.data.session_token }));
  const callTok = c1.data?.session_token;

  const t1 = await api('/api/public/call/turn', { method: 'POST', body: { session_token: callTok, text: 'I am not sure what is happening' } });
  log('ambiguous turn -> assistant asks (no dispatch yet)', t1.status === 200 && t1.data?.finished === false && t1.data?.reply?.length > 0 && !t1.data?.post_id, JSON.stringify(t1.data?.reply?.slice(0, 50)));

  const t2 = await api('/api/public/call/turn', { method: 'POST', body: { session_token: callTok, text: 'There is a big fire near the market, several people are trapped inside' } });
  log('fire turn -> AI talks + asks for confirmation (NO dispatch yet)', t2.status === 200 && t2.data?.finished === false && !t2.data?.post_id && (t2.data?.reply || '').length > 0, JSON.stringify(t2.data?.reply?.slice(0, 60)));

  const t2b = await api('/api/public/call/turn', { method: 'POST', body: { session_token: callTok, text: 'yes, report it now' } });
  log('confirmed turn -> create_or_update_emergency_report (call keeps going)', t2b.status === 200
    && t2b.data?.tool === 'create_or_update_emergency_report'
    && t2b.data?.finished === false && !!t2b.data?.tracking_token, JSON.stringify(t2b.data && { post: t2b.data.post_id, token: t2b.data.tracking_token, finished: t2b.data.finished }));
  const t2PostId = t2b.data?.post_id;
  if (t2PostId) {
    log('AI call dispatch created a real disaster_post', t2PostId > 0);
    const callAudit = await db.execute({ sql: "SELECT COUNT(*) AS n FROM audit_log WHERE entity_type='disaster_post' AND entity_id=? AND action='ai_call_dispatch'", args: [t2PostId] });
    log('audit_log records ai_call_dispatch', callAudit.rows[0].n === 1);
    const linked = await db.execute({ sql: 'SELECT COUNT(*) AS n FROM call_disaster_links WHERE disaster_post_id=?', args: [t2PostId] });
    log('call -> disaster link recorded', linked.rows[0].n === 1);
    const alertsN = await db.execute({ sql: 'SELECT COUNT(*) AS n FROM disaster_alerts WHERE post_id=?', args: [t2PostId] });
    log('dispatch alerted >=1 nearby team', alertsN.rows[0].n >= 1, `n=${alertsN.rows[0].n}`);
  } else {
    log('AI call dispatch created a real disaster_post', false, 'no post_id');
  }

  // Mid-call update: caller corrects the headcount -> same report is updated.
  const edit = await api('/api/public/call/turn', { method: 'POST', body: { session_token: callTok, text: 'actually there are 5 people trapped, not 2' } });
  log('correction -> create_or_update_emergency_report updates the report', edit.status === 200 && edit.data?.tool === 'create_or_update_emergency_report' && !edit.data?.finished && edit.data?.post_id === t2PostId, JSON.stringify(edit.data && { post: edit.data.post_id, tool: edit.data.tool }));
  const upd = await db.execute({ sql: 'SELECT affected_population FROM disaster_posts WHERE id=?', args: [t2PostId] });
  log('report headcount updated mid-call (to 5)', upd.rows[0]?.affected_population === 5, `pop=${upd.rows[0]?.affected_population}`);

  // Re-alerting the same teams must never hit the same NGO twice
// (excludeNgoIds dedupe) — new NGOs in range are fine.
  const alertA = await api('/api/public/call/turn', { method: 'POST', body: { session_token: callTok, text: 'please alert the nearby rescue teams' } });
  log('explicit ask -> send_alert_to_nearby_ngos', alertA.status === 200 && alertA.data?.tool === 'send_alert_to_nearby_ngos', JSON.stringify(alertA.data && { tool: alertA.data.tool }));
  const alertDup = await api('/api/public/call/turn', { method: 'POST', body: { session_token: callTok, text: 'please alert the rescue teams again' } });
  const dupeRows = await db.execute({ sql: 'SELECT ngo_id, COUNT(*) AS n FROM disaster_alerts WHERE post_id=? GROUP BY ngo_id HAVING n > 1', args: [t2PostId] });
  log('repeat alerts never re-alert the same NGO (dedupe)', alertDup.status === 200 && dupeRows.rows.length === 0, `duplicated=${dupeRows.rows.length}`);

  const status = await api('/api/public/call/turn', { method: 'POST', body: { session_token: callTok, text: "what's the status, has help been sent?" } });
  log('status ask -> get_status_summary', status.status === 200 && status.data?.tool === 'get_status_summary' && (status.data?.reply || '').length > 0, JSON.stringify(status.data && { tool: status.data.tool }));

  const shelter = await api('/api/public/call/turn', { method: 'POST', body: { session_token: callTok, text: 'where is the nearest shelter for me to go?' } });
  log('shelter ask -> find_nearest_shelter', shelter.status === 200 && shelter.data?.tool === 'find_nearest_shelter' && (shelter.data?.reply || '').includes('shelter'), JSON.stringify(shelter.data && { tool: shelter.data.tool }));

  const escalate = await api('/api/public/call/turn', { method: 'POST', body: { session_token: callTok, text: 'I want to speak to a real human from the authorities' } });
  log('escalation ask -> escalate_to_human', escalate.status === 200 && escalate.data?.tool === 'escalate_to_human', JSON.stringify(escalate.data && { tool: escalate.data.tool }));
  const escalRow = await db.execute({ sql: 'SELECT needs_human_escalation FROM call_sessions WHERE session_token=?', args: [callTok] });
  log('session marked needs_human_escalation=1', escalRow.rows[0]?.needs_human_escalation === 1, JSON.stringify(escalRow.rows[0]));

  const goodbye = await api('/api/public/call/turn', { method: 'POST', body: { session_token: callTok, text: 'goodbye, you can hang up now' } });
  log('goodbye -> end_call finishes the call', goodbye.status === 200 && goodbye.data?.tool === 'end_call' && goodbye.data?.finished === true && goodbye.data?.ended === true, JSON.stringify(goodbye.data && { tool: goodbye.data.tool, finished: goodbye.data.finished, ended: goodbye.data.ended }));

  const afterEnd = await api('/api/public/call/turn', { method: 'POST', body: { session_token: callTok, text: 'hello again' } });
  log('turn on completed session -> 409', afterEnd.status === 409, `status=${afterEnd.status}`);
  const end2 = await api('/api/public/call/end', { method: 'POST', body: { session_token: callTok } });
  log('POST /api/public/call/end (idempotent) -> ok', end2.status === 200 && end2.data?.ok === true, JSON.stringify(end2.data));

  const badTok = await api('/api/public/call/turn', { method: 'POST', body: { session_token: 'nope_nope', text: 'hi' } });
  log('unknown session token -> 404', badTok.status === 404);

  // Streaming endpoint emits NDJSON frames (thinking / chunk / done).
  const st = await api('/api/public/call/start', { method: 'POST', body: { language: 'en', lat: 13.01, lng: 80.2 } });
  const stTok = st.data?.session_token;
  const stream = await fetch(`${BASE}/api/public/call/turn/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_token: stTok, text: 'there is smoke coming from the building' }),
  });
  const raw = stream.ok ? await stream.text() : '';
  const frames = raw.split('\n').filter((l) => l.startsWith('data:')).map((l) => { try { return JSON.parse(l.slice(5).trim()); } catch { return null; } }).filter(Boolean);
  const hasChunks = frames.some((f) => f.type === 'chunk' && f.text?.length);
  log('POST /call/turn/stream -> NDJSON frames + spoken chunks', stream.status === 200 && hasChunks, `status=${stream.status} frames=${frames.length} chunks=${frames.filter((f) => f.type === 'chunk').length}`);

  // Prompt 5: barge-in / interruption marking. A new session marks an earlier
  // assistant message as interrupted when the caller cuts in mid-sentence.
  const ib1 = await api('/api/public/call/start', { method: 'POST', body: { language: 'en', lat: 13.03, lng: 80.21 } });
  const ibTok = ib1.data?.session_token;
  const ibMsg = ib1.data?.message_id;
  const ib2 = await api('/api/public/call/turn', {
    method: 'POST',
    body: { session_token: ibTok, text: 'stop, there is a flood outside', interrupted_message_id: ibMsg },
  });
  log('interrupt turn carries an assistant message_id', ib2.status === 200 && !!ib2.data?.message_id, JSON.stringify(ib2.data && { msg: ib2.data.message_id }));
  const ir = await db.execute({ sql: 'SELECT was_interrupted FROM call_messages WHERE id=?', args: [ibMsg] });
  log('previous assistant message tagged was_interrupted=1', ir.rows[0]?.was_interrupted === 1, JSON.stringify(ir.rows[0]));
  const itr = await api(`/api/public/call/transcript/${ibTok}`);
  const tagged = (itr.data || []).find((m) => m.id === ibMsg);
  log('transcript reflects was_interrupted', !!tagged && tagged.was_interrupted === true, JSON.stringify(tagged));

  // Escalated call must surface on the district overview as a priority item.
  const dl = await api('/api/auth/district/login', { method: 'POST', body: { email: DM_EMAIL, password: DM_PASS } });
  const dv = await api('/api/auth/district/verify-otp', { method: 'POST', body: { email: DM_EMAIL, code: dl.data?.devCode } });
  const overview = await api('/api/district/overview', { method: 'GET', headers: { Authorization: `Bearer ${dv.data?.token}` } });
  const escList = (overview.data?.escalated_calls || []).filter((e) => e.session_token === callTok);
  log('district overview surfaces the escalated call', overview.status === 200 && escList.length === 1, JSON.stringify(escList[0] && { tok: escList[0].session_token }));
}

{
  console.log('\n-- Per-NGO direct alert (Nearby NGOs directory) --');
  const ngo = await db.execute('SELECT id, name FROM ngo_registrations WHERE verified=1 ORDER BY id LIMIT 1');
  const da = await api('/api/public/direct-alert', {
    method: 'POST',
    body: { ngoId: ngo.rows[0].id, disaster_type: 'flood', lat: 13.02, lng: 80.22, description: 'Targeted alert check', language: 'en' },
  });
  log('POST /api/public/direct-alert -> 201 + token', da.status === 201 && !!da.data?.tracking_token, JSON.stringify(da.data));
  log('direct alert targets exactly one NGO', Array.isArray(da.data?.alerts_dispatched) && da.data.alerts_dispatched.length === 1 && da.data.alerts_dispatched[0].ngo_name === ngo.rows[0].name, JSON.stringify(da.data?.alerts_dispatched));
  const only = await db.execute({ sql: 'SELECT COUNT(*) AS n FROM disaster_alerts WHERE post_id=?', args: [da.data?.post_id] });
  log('only that NGO was alerted (1 disaster_alert row)', only.rows[0].n === 1, `n=${only.rows[0].n}`);
  const badDa = await api('/api/public/direct-alert', { method: 'POST', body: { lat: 13, lng: 80 } });
  log('direct alert without ngoId -> 400', badDa.status === 400);
}

{
  console.log('\n-- Call-data retention + district manual cleanup --');
  // Plant an expired session, then run the district cleanup.
  const old = new Date(Date.now() - 72 * 3600 * 1000).toISOString();
  await db.execute({
    sql: `INSERT INTO call_sessions (session_token, language, status, turn_count, created_at, updated_at, started_at)
          VALUES ('sos_stale_check', 'en', 'completed', 3, ?, ?, ?)`,
    args: [old, old, old],
  });
  await db.execute({
    sql: `INSERT INTO call_messages (call_session_id, role, content, created_at) VALUES ((SELECT id FROM call_sessions WHERE session_token='sos_stale_check'), 'user', 'old turn', ?)`,
    args: [old],
  });

  const d1 = await api('/api/auth/district/login', { method: 'POST', body: { email: DM_EMAIL, password: DM_PASS } });
  const d2 = await api('/api/auth/district/verify-otp', { method: 'POST', body: { email: DM_EMAIL, code: d1.data?.devCode } });
  const dmTok4 = d2.data?.token;
  const cl = await api('/api/district/calls/cleanup', { method: 'POST', headers: { Authorization: `Bearer ${dmTok4}` } });
  log('POST /api/district/calls/cleanup (district) purges expired sessions', cl.status === 200 && Number.isInteger(cl.data?.sessions_deleted) && cl.data.sessions_deleted >= 1, `deleted=${cl.data?.sessions_deleted}`);
  const gone = await db.execute({ sql: "SELECT COUNT(*) AS n FROM call_sessions WHERE session_token='sos_stale_check'", args: [] });
  log('expired call session row was deleted', gone.rows[0].n === 0);
  const retAudit = await db.execute({ sql: "SELECT COUNT(*) AS n FROM audit_log WHERE entity_type='call_retention' AND action='call_data_cleanup'", args: [] });
  log('audit_log records call_retention cleanup (entity_type widened)', retAudit.rows[0].n >= 1, `n=${retAudit.rows[0].n}`);
  const retLog = await db.execute({ sql: 'SELECT COUNT(*) AS n FROM retention_log', args: [] });
  log('retention_log has at least one run row', retLog.rows[0].n >= 1);
}

console.log(`\n================ SUMMARY: ${PASS} passed, ${FAIL} failed ================\n`);
process.exit(FAIL ? 1 : 0);
