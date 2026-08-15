import crypto from 'node:crypto';
import { db } from '../models/db.js';
import { CALL_TURN_LIMIT } from '../config/index.js';
import { createEmergency } from './emergencyService.js';
import { matchAndAlert } from './matchingService.js';
import { haversineKm } from './geoUtils.js';
import { notifyProgress } from '../controllers/disasterController.js';
import { emitTo } from './socketBus.js';
import {
  streamGroqChat, generateGreeting, guessLanguage, extractType, extractCount, extractSeverity,
  transcribeAudio, hasKey, isAffirmative,
} from './groqService.js';

const LANGUAGES = ['en', 'hi', 'bn', 'ta', 'te', 'mr', 'kn'];
const VALID_TYPES = ['flood', 'earthquake', 'landslide', 'cyclone', 'fire', 'other'];
const VALID_SEVERITY = ['minor', 'moderate', 'severe', 'critical'];

const SYSTEM_PROMPT = [
  'You are Suraksha Safe AI, a calm multilingual emergency voice assistant in the middle of a LIVE PHONE CALL with a person in distress.',
  'You are an AI dispatcher, not the authorities themselves. Be honest, brief, calm and reassuring.',
  'SPEAK LIKE A REAL DISPATCHER ON A CALL: short, direct, one or two short sentences per turn. Ask ONE question at a time. Never write lists, numbered steps, "firstly/secondly", bullets, or any markdown. If several things must be conveyed, break them across natural back-and-forth turns, not a long monologue.',
  'Reply in the same language the caller is using.',
  'You have in-call action tools. Call a tool only when the caller has clearly asked for it or clearly needs it. Never fire a tool on every turn, and never repeat an action (re-alerting NGOs, re-notifying contacts) without a fresh explicit request or fresh information.',
  'Gather the disaster type and location. Before creating the first report, if the caller has not clearly confirmed, ask a simple yes/no like "Shall I report this to the rescue teams now?" and create only after a clear yes, or once the caller clearly asks for help.',
  'If the caller later adds or corrects information (changed headcount, disaster type, location), call create_or_update_emergency_report to UPDATE the open report — never create a duplicate.',
  'Use send_alert_to_nearby_ngos, notify_emergency_contacts, find_nearest_shelter, get_status_summary, escalate_to_human and end_call only as the caller actually asks.',
  'After any action, confirm it in one short natural spoken sentence.',
].join(' ');

const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'create_or_update_emergency_report',
      description: 'Create the caller emergency report (dispatching nearby rescue teams), or UPDATE the existing report for this call when the caller gives new or changed details mid-call (changed headcount, disaster type or location). Never creates a duplicate when a report already exists for this call.',
      parameters: {
        type: 'object',
        properties: {
          disaster_type: { type: 'string', enum: VALID_TYPES },
          description: { type: 'string', description: 'what the caller said, in their words' },
          severity: { type: 'string', enum: VALID_SEVERITY },
          headcount: { type: 'integer', description: 'number of people affected, if stated' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'send_alert_to_nearby_ngos',
      description: 'Alert the verified rescue teams near the incident. Only when the caller asks to be alerted, asks whether anyone was notified, or fresh information warrants a fresh alert.',
      parameters: { type: 'object', properties: { radius_km: { type: 'number', description: 'search radius in km (optional)' } }, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'notify_emergency_contacts',
      description: 'Notify the caller stored emergency contacts (family) for this report. Only when the caller asks. Needs a report with contacts on file.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'find_nearest_shelter',
      description: 'Find the nearest verified shelter to the caller and report its name, distance and available capacity.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_status_summary',
      description: 'Summarise what has been logged and dispatched so far in this call (report, teams alerted, dispatches). Use when the caller asks what its happening or has help been sent.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'escalate_to_human',
      description: 'Mark this call for a human responder to follow up (it appears as a priority item on the district dashboard). Use when the caller asks to speak to a real person, or clearly needs it.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'end_call',
      description: 'The caller is done / saying goodbye. Acknowledge and end the call gracefully.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
];

function makeSessionToken() {
  return `sos_${crypto.randomBytes(9).toString('hex')}`;
}

const cleanType = (v) => (VALID_TYPES.includes(v) ? v : null);
const cleanSeverity = (v) => (VALID_SEVERITY.includes(v) ? v : null);
const asInt = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};
const asNumber = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const argsOf = (raw) => {
  try { return JSON.parse(raw || '{}'); } catch { return {}; }
};
const noop = () => {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Remove Groq's inline function/tool call markup (e.g. <function=name>{...}</function>) from prose. */
const stripToolMarkup = (text) => String(text || '')
  .replace(/<function=[^>]*>[\s\S]*?<\/function>/gi, '')
  .replace(/<tools>[\s\S]*?<\/tools>/gi, '')
  .replace(/<tool_calls>[\s\S]*?<\/tool_calls>/gi, '')
  .trim();
const cleanSpeech = (text) => stripToolMarkup(text).trim();

/** Start a new AI emergency call session. Anonymous. Greeting is varied per call. */
export async function startCall({ language, lat, lng, suggestedType, caller }) {
  const token = makeSessionToken();
  const now = new Date().toISOString();
  const lang = LANGUAGES.includes(language) ? language : 'en';
  const reporterContact = String(caller?.name || caller?.contact || '').trim() || null;
  const citizenId = caller?.citizenId ? Number(caller.citizenId) : null;
  const { lastInsertRowid } = await db.execute({
    sql: `INSERT INTO call_sessions
      (session_token, language, status, suggested_type, lat, lng, reporter_contact, citizen_id, turn_count, created_at, updated_at, started_at)
      VALUES (?,?, 'active', ?,?,?,?,?, 0, ?, ?, ?)`,
    args: [token, lang, suggestedType || null, lat ? Number(lat) : null, lng ? Number(lng) : null, reporterContact, citizenId, now, now, now],
  });
  const sessionId = Number(lastInsertRowid);
  const reply = await generateGreeting(lang);
  const welcome = await appendMessage(sessionId, 'assistant', reply);
  return { session_token: token, reply, message_id: Number(welcome.lastInsertRowid) };
}

function getSession(sessionToken) {
  return db.execute({ sql: `SELECT * FROM call_sessions WHERE session_token = ?`, args: [sessionToken] });
}

function appendMessage(sessionId, role, content, meta) {
  return db.execute({
    sql: `INSERT INTO call_messages (call_session_id, role, content, meta, created_at) VALUES (?,?,?,?,?)`,
    args: [sessionId, role, content, meta ? JSON.stringify(meta) : null, new Date().toISOString()],
  });
}

async function audit(notes, action, entityType = 'call_session', entityId = null) {
  await db.execute({
    sql: `INSERT INTO audit_log (entity_type, entity_id, action, actor_type, actor_id, notes, created_at)
          VALUES (?,?,?, 'system', NULL, ?, ?)`,
    args: [entityType, entityId, action, notes, new Date().toISOString()],
  });
}

async function loadHistory(session) {
  const rows = await db.execute({
    sql: `SELECT role, content FROM call_messages WHERE call_session_id = ? ORDER BY id ASC`,
    args: [session.id],
  });
  const msgs = rows.rows;
  const trimmed = msgs.length > CALL_TURN_LIMIT * 2 ? msgs.slice(-CALL_TURN_LIMIT * 2) : msgs;
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    ...trimmed.map((m) => ({ role: m.role === 'system' ? 'assistant' : m.role, content: m.content })),
  ];
}

/** Split generated speech into short, complete spoken segments (sentences/clauses). */
function splitUtterances(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return [];
  const sentences = trimmed.match(/[^.!?…।]+[.!?…।]*(?:\s+|$)/g) || [trimmed];
  const out = [];
  for (let s of sentences) {
    s = s.trim();
    if (!s) continue;
    if (s.length > 220) {
      for (const c of s.split(/(?<=[,;:—])\s+/)) { const t = c.trim(); if (t) out.push(t); }
    } else {
      out.push(s);
    }
  }
  return out;
}

async function latestLinkedPostBySession(sessionId) {
  const rows = await db.execute({
    sql: `SELECT p.* FROM disaster_posts p
          JOIN call_disaster_links l ON l.disaster_post_id = p.id
          WHERE l.call_session_id = ? ORDER BY l.id DESC LIMIT 1`,
    args: [sessionId],
  });
  return rows.rows[0] || null;
}

// ---------------------------------------------------------------------------
// In-call actions — each performs REAL backend logic and writes audit_log.
// C = { session, sessionToken, now, affirmed, hasCoords, language, rawText }
// ---------------------------------------------------------------------------

async function actionCreateOrUpdate(C, args) {
  const existing = await latestLinkedPostBySession(C.session.id);
  const type = cleanType(args.disaster_type) || (existing && cleanType(existing.disaster_type));
  const severity = cleanSeverity(args.severity);
  const headcount = asInt(args.headcount) ?? extractCount(C.rawText);
  const description = String(args.description || C.rawText || '').trim().slice(0, 600);
  const reportedType = cleanType(C.rawText);

  if (existing) {
    const fields = [];
    const vals = [];
    if (type) { fields.push('disaster_type = ?'); vals.push(type); }
    if (severity) { fields.push('severity_level = ?'); vals.push(severity); }
    if (headcount) { fields.push('affected_population = ?'); vals.push(headcount); }
    if (description) { fields.push('description = ?'); vals.push(description); }
    if (fields.length) {
      vals.push(existing.id);
      await db.execute({ sql: `UPDATE disaster_posts SET ${fields.join(', ')} WHERE id = ?`, args: vals });
      await audit(`Updated report #${existing.id} (${type || existing.disaster_type}) on call ${C.sessionToken}`, 'ai_call_report_updated', 'disaster_post', existing.id);
    }
    await audit(`AI updated the emergency report mid-call (session ${C.sessionToken}, report #${existing.id})`, 'ai_call_report_updated', 'call_session', C.session.id);
    return {
      kind: 'updated',
      resultText: `Your report was updated: ${type || existing.disaster_type}, ${severity || existing.severity_level}${headcount ? `, ${headcount} people` : ''}.`,
      chip: `📝 Report updated · ${type || existing.disaster_type}${headcount ? ` · ${headcount} people` : ''}`,
      post_id: existing.id,
      tracking_token: existing.tracking_token,
      tracking_url: `/track/${existing.tracking_token}`,
    };
  }

  if (!C.hasCoords) {
    return { resultText: "I don't know the caller's location yet. Ask them roughly where they are before creating the report.", soft: true };
  }
  if (!C.affirmed && !reportedType) {
    return { resultText: 'The caller has not clearly confirmed the emergency. Ask a simple yes/no such as "Shall I report this to the rescue teams now?" and only create after a clear yes, or once the caller explicitly asks for help.' };
  }

  const created = await createEmergency({
    disaster_type: type || reportedType || 'other',
    severity_level: severity || extractSeverity(C.rawText) || 'severe',
    lat: Number(C.session.lat),
    lng: Number(C.session.lng),
    description: description || `A ${type || reportedType || 'situation'} reported by voice call`,
    language: C.language,
    affected_population: headcount,
    is_quick_sos: false,
    session_id: C.sessionToken,
    source: 'ai_call',
    reporter_contact: C.session.reporter_contact || undefined,
    citizen_id: C.session.citizen_id || undefined,
    auditAction: 'ai_call_dispatch',
  });

  await db.execute({
    sql: `INSERT INTO call_disaster_links (call_session_id, disaster_post_id, created_at) VALUES (?,?,?)`,
    args: [C.session.id, created.post_id, C.now],
  });
  await audit(`AI created report #${created.post_id} + dispatched ${created.alerts_dispatched?.length || 0} team(s) (session ${C.sessionToken})`, 'ai_call_dispatch', 'call_session', C.session.id);

  return {
    kind: 'created',
    resultText: `A report was created and ${created.alerts_dispatched?.length || 0} nearby teams were notified for ${type || reportedType || 'the situation'}.`,
    chip: `✅ Report created · ${created.alerts_dispatched?.length || 0} nearby team(s) notified`,
    post_id: created.post_id,
    tracking_token: created.tracking_token,
    tracking_url: created.tracking_url,
    alerts: created.alerts_dispatched,
  };
}

async function actionSendNgoAlert(C, args) {
  const existing = await latestLinkedPostBySession(C.session.id);
  if (!existing) return { resultText: 'There is no report for this call yet to alert teams about. First confirm the report details.' };
  const alertedIds = (await db.execute({ sql: 'SELECT DISTINCT ngo_id FROM disaster_alerts WHERE post_id = ?', args: [existing.id] })).rows.map((r) => r.ngo_id);
  const radius = asNumber(args.radius_km);
  const created = await matchAndAlert({
    post: {
      id: existing.id,
      disaster_type: existing.disaster_type,
      severity_level: existing.severity_level,
      description: existing.description || '',
      location_lat: existing.location_lat,
      location_lng: existing.location_lng,
      tracking_token: existing.tracking_token,
      confirmation_count: existing.confirmation_count || 0,
    },
    radiusKm: radius,
    excludeNgoIds: alertedIds,
  });
  await audit(`AI alerted ${created.length} nearby team(s) for report #${existing.id} (session ${C.sessionToken})`, 'ai_call_alerted_ngos', 'call_session', C.session.id);
  const names = created.map((a) => a.ngo_name).slice(0, 4).join(', ');
  return {
    kind: 'alerted',
    resultText: `${created.length} verified nearby team(s) were alerted${names ? ` (${names})` : ''}.`,
    chip: `🚨 Alert sent to ${created.length} nearby team(s)`,
    alerted: created.map((a) => ({ id: a.id, ngo_name: a.ngo_name, distance_km: a.distance_km })),
  };
}

async function actionNotifyContacts(C) {
  const existing = await latestLinkedPostBySession(C.session.id);
  if (!existing) return { resultText: "There's no report on file yet to notify contacts for." };
  const contacts = (await db.execute({ sql: 'SELECT * FROM emergency_contacts WHERE disaster_post_id = ?', args: [existing.id] })).rows;
  const hasReporter = Boolean(existing.reporter_contact);
  if (!contacts.length && !hasReporter) return { resultText: "There are no emergency contacts on file for this report, so nothing to notify." };
  await notifyProgress(existing.id, 'A rescue update was shared for the Suraksha AI call.', `/track/${existing.tracking_token}`);
  await audit(`AI notified ${contacts.length} stored contact(s)${hasReporter ? ' + reporter' : ''} for report #${existing.id} (session ${C.sessionToken})`, 'ai_call_notified_contacts', 'call_session', C.session.id);
  const total = contacts.length + (hasReporter ? 1 : 0);
  return { kind: 'contacts_notified', resultText: `${total} emergency contact(s) were notified.`, chip: `📣 Notified ${total} emergency contact(s)` };
}

async function actionFindShelter(C) {
  const rows = (await db.execute({
    sql: `SELECT id, name, location_lat, location_lng, capacity, current_occupancy, contact_phone FROM shelters WHERE verified = 1`,
    args: [],
  })).rows;
  if (!rows.length || !C.session.lat || !C.session.lng) {
    return { resultText: "There are no verified shelters listed nearby right now, or the caller's location is unknown." };
  }
  let best = null;
  for (const s of rows) {
    if (s.location_lat == null || s.location_lng == null) continue;
    const d = haversineKm(Number(C.session.lat), Number(C.session.lng), s.location_lat, s.location_lng);
    if (!best || d < best.distance) best = { s, distance: d };
  }
  if (!best) return { resultText: "No verified shelter was found close to the caller's location." };
  const slots = Math.max(0, (best.s.capacity || 0) - (best.s.current_occupancy || 0));
  const dkm = Number(best.distance).toFixed(1);
  return {
    kind: 'shelter',
    resultText: `The nearest verified shelter is ${best.s.name}, about ${dkm} kilometres away. It has capacity for ${best.s.capacity} and ${slots} spaces free now. Contact ${best.s.contact_phone || 'not listed'}.`,
    chip: `🏠 ${best.s.name} · ${dkm} km · ${slots} slots open`,
  };
}

async function actionStatusSummary(C) {
  const existing = await latestLinkedPostBySession(C.session.id);
  if (!existing) return { resultText: 'Nothing has been logged for this call yet. No report, so nothing dispatched.' };
  const alerts = (await db.execute({ sql: `SELECT status, COUNT(*) AS n FROM disaster_alerts WHERE post_id = ? GROUP BY status`, args: [existing.id] })).rows;
  const byStatus = alerts.reduce((a, r) => { a[r.status] = Number(r.n); return a; }, {});
  const dispatches = (await db.execute({
    sql: `SELECT d.status, COUNT(*) AS n FROM dispatches d JOIN disaster_alerts al ON al.id = d.alert_id WHERE al.post_id = ? GROUP BY d.status`,
    args: [existing.id],
  })).rows;
  const totalAlerted = Object.values(byStatus).reduce((a, b) => a + b, 0);
  const claimed = byStatus.claimed || 0;
  const enRoute = dispatches.some((d) => d.status === 'en_route');
  const done = dispatches.some((d) => d.status === 'completed');
  const summaryParts = [
    `Report #${existing.id}: a ${existing.disaster_type}, severity ${existing.severity_level}.`,
    `${totalAlerted} nearby team(s) were notified${claimed ? `, ${claimed} claimed` : ''}${enRoute ? ', at least one is now en route' : ''}.`,
  ];
  if (done) summaryParts.push('At least one team has completed the dispatch.');
  await audit(`AI recapped status for report #${existing.id} (session ${C.sessionToken})`, 'ai_call_status_summary', 'call_session', C.session.id);
  return {
    kind: 'summary',
    resultText: summaryParts.join(' '),
    chip: `📋 ${existing.disaster_type} · ${totalAlerted} team(s) engaged${enRoute ? ' · on the way' : ''}`,
  };
}

async function actionEscalate(C) {
  const at = new Date().toISOString();
  await db.execute({ sql: `UPDATE call_sessions SET needs_human_escalation = 1, updated_at = ? WHERE id = ?`, args: [at, C.session.id] });
  await audit(`Call escalated to a human (session ${C.sessionToken}, needs_human_escalation=1)`, 'escalated_to_human', 'call_session', C.session.id);
  emitTo('role:district_official', 'call:escalated', { session_token: C.sessionToken, session_id: C.session.id, at, needs_human: true });
  return {
    kind: 'escalated',
    resultText: 'This call has been flagged for a human responder to follow up. They will see it as a priority item and call the person back.',
    chip: '🆘 Escalated — a human responder will call back',
  };
}

async function actionEnd(C) {
  const at = new Date().toISOString();
  await db.execute({
    sql: `UPDATE call_sessions SET status = 'completed', call_ended_reason = 'ai', completed_at = ?, updated_at = ? WHERE id = ? AND status = 'active'`,
    args: [at, at, C.session.id],
  });
  await audit(`AI ended the call gracefully (session ${C.sessionToken})`, 'ai_end_call', 'call_session', C.session.id);
  return { kind: 'ended', resultText: 'Call ended. Goodbye, stay safe.', finished: true, ended: true, chip: '📞 Call ended' };
}

async function performAction(C, name, argsRaw) {
  switch (name) {
    case 'create_or_update_emergency_report': return actionCreateOrUpdate(C, argsOf(argsRaw));
    case 'send_alert_to_nearby_ngos': return actionSendNgoAlert(C, argsOf(argsRaw));
    case 'notify_emergency_contacts': return actionNotifyContacts(C);
    case 'find_nearest_shelter': return actionFindShelter(C);
    case 'get_status_summary': return actionStatusSummary(C);
    case 'escalate_to_human': return actionEscalate(C);
    case 'end_call': return actionEnd(C);
    default: return null;
  }
}

/** Deterministic no-key editor (same observable flow when GROQ_API_KEY is absent). */
function runMockEditor({ rawText, fresh, affirmed, hasCoords }) {
  const text = String(rawText || '');
  const type = extractType(text) !== 'other' ? extractType(text) : fresh.suggested_type;
  if (!type || type === 'other') {
    return { content: 'I hear you. Tell me what is happening — is it a flood, fire, earthquake or something else?' };
  }
  if (!hasCoords) {
    return { content: `Thank you — I've noted a ${type} situation. About where are you right now?` };
  }
  if (!affirmed) {
    return { content: `Before I report help — I've noted a ${type} situation at your location. Shall I report this to the rescue teams now? Just say yes to confirm.` };
  }
  return { tool: 'create_or_update_emergency_report', args: JSON.stringify({ disaster_type: type, description: text, severity: extractSeverity(text), headcount: extractCount(text) }) };
}

// ---------------------------------------------------------------------------
// Deterministic action-intent detection. The browser demo must reliability
// exercise each backend action, so we detect explicit intents from the caller's
// words and fire the real action ourselves, then let the LLM narrate it. The
// LLM can ALSO call a tool on its own (create/update, etc.) when it chooses.
// Returns the tool name to run, or null to let the model drive the turn.
// ---------------------------------------------------------------------------
function detectActionIntent(rawText) {
  const t = String(rawText || '').toLowerCase();
  if (/\b(goodbye|good bye|bye)\b/.test(t) || /(hang\s*up|end (this |the )?call|disconnect|that'?s all (for )?now)/.test(t)) return 'end_call';
  if (/(speak (to|with)|talk (to|with)|want (a|to talk)|connect me (to|with)|put me).{0,25}(human|person|agent|officer|authority|man|real person|someone)/.test(t) || /(human|real person|officer|agent)\b.{0,25}\b(speak|talk|help)/.test(t)) return 'escalate_to_human';
  if (/(shelter|safe place|where .{0,15}(go|stay|hide|evacuat))/.test(t)) return 'find_nearest_shelter';
  if (/(notify|inform|let|tell|call|contact).{0,15}(family|contacts|wife|husband|mother|father|parents|kids|children|home)/.test(t)) return 'notify_emergency_contacts';
  if (/(status|update|what.?s happening|what is happening|did .{0,25}(help|teams|rescue|anyone)|have (the )?teams|been sent|any news|is help coming|arrived|reached)/.test(t)) return 'get_status_summary';
  if (/alert|notify|inform|contact|reach|dispatch|send.{0,20}(team|ngo|rescue|responder|authorit|fire|help)/.test(t) || /\b(ats?|alert)\b.{0,30}(ngo|team|rescue)/.test(t)) return 'send_alert_to_nearby_ngos';
  return null;
}

const applyActionResult = (C, r, { tc, final, messages, events, emitEvent }) => {
  if (!r) return false;
  if (r.chip) {
    emitEvent({ type: 'event', chip: r.chip });
    events.push({ type: 'event', chip: r.chip });
  }
  if (tc) final.tool = final.tool || tc.function?.name;
  if (r.post_id) final.post_id = r.post_id;
  if (r.tracking_token) final.tracking_token = r.tracking_token;
  if (r.tracking_url) final.tracking_url = r.tracking_url;
  if (r.alerts) final.alerts = r.alerts;
  if (tc) messages.push({ role: 'assistant', content: '', tool_calls: [tc] });
  messages.push({ role: 'tool', tool_call_id: tc?.id || 'det', content: r.resultText || '(done)' });
  if (r.finished || r.ended) {
    final.finished = !!r.finished;
    final.ended = !!r.ended;
    final.reply = r.resultText || '';
    if (final.reply) emitEvent({ type: 'chunk', text: final.reply });
    return true; // call is over
  }
  return false;
};

// ---------------------------------------------------------------------------
// Agentic turn driver. `emitEvent(obj)` streams to the wire (or is a no-op).
// Returns { final, events } where events are the system-event chips.
// ---------------------------------------------------------------------------
async function driveTurn({ fresh, sessionToken, rawText, finalLang, now, emitEvent = noop }) {
  const hasCoords = Boolean(fresh.lat && fresh.lng);
  const affirmed = isAffirmative(rawText);
  const C = { session: fresh, sessionToken, now, affirmed, hasCoords, language: finalLang, rawText };

  let messages = await loadHistory(fresh);
  const events = [];
  const final = { finished: false, ended: false, tool: null, post_id: null, tracking_token: null, tracking_url: null, alerts: null, provider: 'groq' };

  // ---- 1) Deterministic action pass (reliable demo of every backend action) ----
  const existing = await latestLinkedPostBySession(fresh.id);
  const rawType = extractType(rawText);
  const detCreateType = rawType !== 'other' ? rawType : fresh.suggested_type;
  // Create only after explicit confirmation (or when new type details warrant
  // updating the already-open report) — preserves the confirm-first gate.
  let detCreate = false;
  if (!existing) detCreate = Boolean(affirmed && detCreateType && hasCoords);
  else detCreate = Boolean((rawType !== 'other' || extractCount(rawText)) && detCreateType);

  const intent = detectActionIntent(rawText);
  const detTool = intent || (detCreate ? 'create_or_update_emergency_report' : null);
  if (detTool) {
    const detArgs = detTool === 'create_or_update_emergency_report'
      ? JSON.stringify({
          disaster_type: detCreateType || undefined,
          description: String(rawText || '').slice(0, 600),
          severity: extractSeverity(rawText),
          headcount: extractCount(rawText),
        })
      : '{}';
    const r = await performAction(C, detTool, detArgs);
    const tc = { id: `det_${Date.now()}`, type: 'function', function: { name: detTool, arguments: detArgs } };
    const over = applyActionResult(C, r, { final, messages, events, emitEvent, tc });
    if (over) return { final, events };
    final.tool = final.tool || detTool;
    // Speak the deterministic outcome directly — skips a full LLM round-trip,
    // so actions confirm instantly. The action's resultText is already the
    // spoken line the caller should hear.
    const direct = cleanSpeech(r?.resultText || '');
    if (direct) {
      for (const seg of splitUtterances(direct)) emitEvent({ type: 'chunk', text: seg });
      const rec = await appendMessage(fresh.id, 'assistant', direct);
      final.reply = direct;
      final.message_id = Number(rec.lastInsertRowid);
    } else {
      final.fallback = true;
    }
    return { final, events };
  }

  // ---- 2) Normal LLM round (create/update, open questions, small talk) ----
  let content = '';
  let toolCalls = [];
  let mock = null;

  if (hasKey()) {
    for (let attempt = 0; ; attempt++) {
      let failed = false;
      try {
        for await (const ev of streamGroqChat({ messages, tools: TOOLS })) {
          if (ev.type === 'complete') { content = ev.content || ''; toolCalls = ev.toolCalls || []; }
        }
      } catch { failed = true; }
      if (!failed && (content.trim() || (toolCalls && toolCalls.length))) break;
      if (attempt >= (failed ? 1 : 2)) break;
      emitEvent({ type: 'thinking' });
      await sleep(250 * (attempt + 1));
    }
  } else {
    mock = runMockEditor({ rawText, fresh, affirmed, hasCoords });
    content = mock.content || '';
    if (mock.tool) toolCalls = [{ id: `tool_${Date.now()}_M`, type: 'function', function: { name: mock.tool, arguments: mock.args || '{}' } }];
  }

  if (Array.isArray(toolCalls) && toolCalls.length) {
    const tc = toolCalls[0];
    const r = await performAction(C, tc.function?.name, tc.function?.arguments);
    const over = applyActionResult(C, r, { final, tc, messages, events, emitEvent });
    if (over) return { final, events };
    if (!r) return { final, events };
    // Tool ran: confirm the outcome instantly using the action's own resultText
    // (no second LLM round-trip).
    final.tool = final.tool || tc.function?.name;
    const direct = cleanSpeech(r.resultText || '');
    if (direct) {
      for (const seg of splitUtterances(direct)) emitEvent({ type: 'chunk', text: seg });
      const rec = await appendMessage(fresh.id, 'assistant', direct);
      final.reply = direct;
      final.message_id = Number(rec.lastInsertRowid);
    }
    return { final: { ...final }, events };
  }

  // ---- 3) Narration / fallback ----
  const narration = cleanSpeech(content);
  if (narration) {
    for (const seg of splitUtterances(narration)) emitEvent({ type: 'chunk', text: seg });
    const rec = await appendMessage(fresh.id, 'assistant', narration);
    final.reply = narration;
    final.message_id = Number(rec.lastInsertRowid);
    return { final, events };
  }
  if (mock) { final.fallback = true; return { final, events }; }
  const fallbackText = "I'm with you. Could you tell me what's happening and roughly where you are right now?";
  emitEvent({ type: 'chunk', text: fallbackText });
  const rec = await appendMessage(fresh.id, 'assistant', fallbackText);
  final.reply = fallbackText;
  final.message_id = Number(rec.lastInsertRowid);
  return { final, events };
}

/** Resolve an utterance to text (Web Speech fallback or server Whisper). */
async function resolveTranscript({ text, audio, language }) {
  let rawText = String(text || '').trim();
  if (audio?.buffer && hasKey()) {
    try {
      const dec = await transcribeAudio({ blob: new Blob([audio.buffer], { type: audio.mimetype || 'audio/webm' }), language: language || 'en' });
      rawText = String(dec.text || '').trim() || rawText;
    } catch { /* keep client transcript */ }
  }
  return rawText;
}

const persistUserTurn = async (session, rawText, finalLang) => {
  await appendMessage(session.id, 'user', rawText, { language: finalLang, intents: extractType(rawText) });
};

const persistSessionMeta = async ({ session, rawText, finalLang, newLat, newLng, now }) => {
  const newType = extractType(rawText);
  // Re-read the freshest suggested_type so we never clobber the caller's
  // stated disaster type with a stale value from an earlier turn.
  let currentSuggested = session.suggested_type;
  try {
    const cur = await db.execute({ sql: 'SELECT suggested_type FROM call_sessions WHERE id = ?', args: [session.id] });
    if (cur.rows[0]?.suggested_type) currentSuggested = cur.rows[0].suggested_type;
  } catch { /* keep stale */ }
  const typeToPersist = (newType !== 'other' && VALID_TYPES.includes(newType)) ? newType : currentSuggested;
  await db.execute({
    sql: `UPDATE call_sessions SET language = ?, lat = COALESCE(?, lat), lng = COALESCE(?, lng), suggested_type = ?, turn_count = turn_count + 1, updated_at = ? WHERE id = ?`,
    args: [finalLang, newLat, newLng, typeToPersist, now, session.id],
  });
};

/** Non-streaming entry point — used by POST /call/turn and the regression suite. */
export async function runTurn({ sessionToken, text, language, lat, lng, audio, interruptedMessageId }) {
  const found = await getSession(sessionToken);
  const session = found.rows && found.rows[0];
  if (!session) return { error: 'Session not found', status: 404 };
  if (session.status !== 'active') return { error: `This call has already ended (${session.status})`, status: 409 };

  const rawText = await resolveTranscript({ text, audio, language: language || session.language });
  if (!rawText) return { error: 'No transcript or audio provided', status: 400 };

  const now = new Date().toISOString();
  const currentLang = LANGUAGES.includes(session.language) ? session.language : 'en';
  const finalLang = guessLanguage(rawText, language || currentLang);

  if (interruptedMessageId) {
    await db.execute({ sql: `UPDATE call_messages SET was_interrupted = 1 WHERE id = ? AND call_session_id = ?`, args: [Number(interruptedMessageId), session.id] });
  }

  const newLat = lat ? Number(lat) : session.lat;
  const newLng = lng ? Number(lng) : session.lng;
  await persistUserTurn(session, rawText, { language: finalLang });
  await persistSessionMeta({ session, rawText, finalLang, newLat, newLng, now });

  const fresh = (await getSession(sessionToken)).rows[0];
  const { final, events } = await driveTurn({ fresh, session: fresh, sessionToken, rawText, finalLang, now });

  const payload = { ok: true, ...final, events, provider: final.provider || 'groq', transcript: await listTranscript(fresh.id) };
  if (!payload.reply) payload.reply = '…';
  return payload;
}

/** Streaming entry point — used by POST /call/turn/stream. */
export async function runTurnStream({ sessionToken, text, language, lat, lng, audio, interruptedMessageId, send }) {
  const emitAll = send || noop;
  const found = await getSession(sessionToken);
  const session = found.rows && found.rows[0];
  if (!session) { emitAll({ type: 'error', error: 'Session not found' }); return; }
  if (session.status !== 'active') { emitAll({ type: 'error', error: `This call has already ended (${session.status})` }); return; }

  const rawText = await resolveTranscript({ text, audio, language: language || session.language });
  if (!rawText) { emitAll({ type: 'error', error: 'No transcript or audio provided' }); return; }

  const now = new Date().toISOString();
  const finalLang = guessLanguage(rawText, language || session.language);

  if (interruptedMessageId) {
    await db.execute({ sql: `UPDATE call_messages SET was_interrupted = 1 WHERE id = ? AND call_session_id = ?`, args: [Number(interruptedMessageId), session.id] });
  }
  emitAll({ type: 'thinking' });

  const newLat = lat ? Number(lat) : session.lat;
  const newLng = lng ? Number(lng) : session.lng;
  await persistUserTurn(session, rawText, { language: finalLang });
  await persistSessionMeta({ session, rawText, finalLang, newLat, newLng, now });

  const fresh = (await getSession(sessionToken)).rows[0];
  const emitEvent = (obj) => emitAll(obj);
  const { final, events } = await driveTurn({ session: fresh, fresh, sessionToken, rawText, finalLang, now, emitEvent });

  emitAll({ type: 'done', message_id: final.message_id || null, reply: final.reply || '', finished: !!final.finished, ended: !!final.ended, tool: final.tool, post_id: final.post_id, tracking_token: final.tracking_token, tracking_url: final.tracking_url, events });
}

/** End a session early (caller hangs up before the AI ends it). */
export async function endCall({ sessionToken }) {
  const found = await getSession(sessionToken);
  if (!found.rows[0]) return { error: 'Session not found', status: 404 };
  const session = found.rows[0];
  if (session.status === 'active') {
    await db.execute({
      sql: `UPDATE call_sessions SET status = 'completed', call_ended_reason = 'user', completed_at = ?, updated_at = ? WHERE id = ?`,
      args: [new Date().toISOString(), new Date().toISOString(), session.id],
    });
  }
  return { ok: true };
}

/** Full transcript for the call UI. */
export async function listTranscript(sessionId) {
  const rows = await db.execute({
    sql: `SELECT id, role, content, was_interrupted, created_at FROM call_messages WHERE call_session_id = ? ORDER BY id ASC`,
    args: [sessionId],
  });
  return rows.rows.map((r) => ({
    id: r.id,
    role: r.role,
    content: r.content,
    was_interrupted: r.was_interrupted === 1,
    created_at: r.created_at,
  }));
}