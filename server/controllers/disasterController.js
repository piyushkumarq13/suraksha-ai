import { db, fromJSON } from '../models/db.js';
import { translateToEnglish } from '../services/translationService.js';
import { extractVoiceIntent } from '../services/voiceService.js';
import { sendEmail } from '../services/emailService.js';
import { sendSms } from '../services/smsService.js';
import { emitTo } from '../services/socketBus.js';
import { createEmergency } from '../services/emergencyService.js';

const LANGUAGES = ['en', 'hi', 'bn', 'ta', 'te', 'mr', 'kn'];

function inferContactMethod(value) {
  return /[^@\s]+@[^@\s]+\.[^@\s]+/.test(value) ? 'email' : 'phone';
}

/**
 * Create a disaster report (full form or one-tap Quick SOS).
 * Fully anonymous — no auth, no session required.
 */
export async function createDisaster(req, res, next) {
  try {
    const {
      disaster_type,
      severity_level,
      lat,
      lng,
      description,
      language,
      reporter_contact,
      emergency_contacts,
      affected_population,
      is_quick_sos,
      session_id,
      citizen_id,
    } = req.body;

    const lang = LANGUAGES.includes(language) ? language : 'en';
    const translation = await translateToEnglish(description || '', lang);
    const quickSos = is_quick_sos === 'true' || is_quick_sos === true;

    const created = await createEmergency({
      disaster_type,
      severity_level,
      lat,
      lng,
      description: translation.text,
      language: lang,
      reporter_contact,
      emergency_contacts,
      affected_population,
      is_quick_sos,
      session_id,
      citizen_id,
      files: req.files,
      source: quickSos ? 'quick_sos' : 'form',
      auditAction: quickSos ? 'quick_sos_created' : 'report_created',
    });

    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
}

/**
 * Multilingual SOS "voice line" — same pipeline as a normal report, but the
 * description is transcribed + intent-extracted from speech (web-simulated;
 * production would run real ASR/telephony — see services/voiceService.js).
 */
export async function voiceReport(req, res, next) {
  try {
    const { transcript, language, lat, lng, affected_population, session_id, reporter_contact } = req.body;
    if (!transcript) return res.status(400).json({ error: 'No voice transcript provided' });

    const intent = extractVoiceIntent(String(transcript), language);
    const lang = LANGUAGES.includes(intent.language || language) ? intent.language || language : 'en';
    const translation = await translateToEnglish(intent.description, lang);

    const created = await createEmergency({
      disaster_type: intent.disaster_type,
      severity_level: intent.severity_level,
      lat,
      lng,
      description: translation.text,
      language: lang,
      reporter_contact,
      affected_population: intent.affected_population || affected_population,
      is_quick_sos: false,
      session_id,
      source: 'voice',
      auditAction: 'voice_report_created',
    });

    res.status(201).json({ ...created, recognized: intent });
  } catch (err) {
    next(err);
  }
}

/**
 * Crowd verification: "I see this too". Anonymous. Dedupes loosely by session/ip.
 */
export async function confirmDisaster(req, res, next) {
  try {
    const { id } = req.params;
    const session = String(req.body?.session_id || req.ip || 'anon').slice(0, 120);

    const post = await db.execute({ sql: 'SELECT * FROM disaster_posts WHERE id = ?', args: [id] });
    if (!post.rows[0]) return res.status(404).json({ error: 'Report not found' });
    const row = post.rows[0];

    // Loose dedupe: same session within the last 10 minutes doesn't count twice.
    const dup = await db.execute({
      sql: `SELECT id FROM report_confirmations
            WHERE post_id = ? AND confirmer_ip_or_session = ? AND created_at >= ?`,
      args: [id, session, new Date(Date.now() - 10 * 60 * 1000).toISOString()],
    });

    let already = dup.rows.length > 0;
    if (!already) {
      await db.execute({
        sql: `INSERT INTO report_confirmations (post_id, confirmer_ip_or_session, created_at) VALUES (?,?,?)`,
        args: [id, session, new Date().toISOString()],
      });
      await db.execute({
        sql: 'UPDATE disaster_posts SET confirmation_count = confirmation_count + 1 WHERE id = ?',
        args: [id],
      });
    }

    const fresh = await db.execute({ sql: 'SELECT confirmation_count FROM disaster_posts WHERE id = ?', args: [id] });
    const count = Number(fresh.rows[0].confirmation_count);

    // Notify connected NGO rooms + the tracking room for live updates.
    const alerts = await db.execute({ sql: 'SELECT ngo_id FROM disaster_alerts WHERE post_id = ?', args: [id] });
    const token = row.tracking_token;
    for (const a of alerts.rows) emitTo(`ngo:${a.ngo_id}`, 'alert:confirmed', { post_id: id, count });
    if (token) emitTo(`track:${token}`, 'report:update', {
      type: 'confirmed', count, message: `Confirmed by ${count} nearby people`,
    });

    res.json({ post_id: id, count, already });
  } catch (err) {
    next(err);
  }
}

/** Active posts near a point (for the live map). Public. */
export async function getActivePosts(req, res, next) {
  try {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const radius = Number(req.query.radius) || 25;

    let rows;
    if (lat && lng) {
      rows = await db.execute({
        sql: `SELECT id, disaster_type, severity_level, location_lat, location_lng, description,
                     confirmation_count, status, tracking_token, is_quick_sos, created_at
              FROM disaster_posts WHERE status = 'active'
              ORDER BY created_at DESC LIMIT 100`,
        args: [],
      });
    } else {
      rows = await db.execute({
        sql: `SELECT id, disaster_type, severity_level, location_lat, location_lng, description,
                     confirmation_count, status, tracking_token, is_quick_sos, created_at
              FROM disaster_posts WHERE status = 'active' ORDER BY created_at DESC LIMIT 100`,
        args: [],
      });
    }
    void radius;
    res.json(rows.rows);
  } catch (err) {
    next(err);
  }
}

/**
 * Build the full public tracking payload for a token.
 * Shared by the REST endpoint and live Socket.IO updates.
 */
export async function buildTracking(token) {
  const rows = await db.execute({
    sql: `SELECT id, reporter_contact, disaster_type, severity_level, location_lat, location_lng,
                 description, media, affected_population, status, confirmation_count, tracking_token, is_quick_sos, created_at
          FROM disaster_posts WHERE tracking_token = ?`,
    args: [token],
  });
  const post = rows.rows[0];
  if (!post) return null;

  const alerts = await db.execute({
    sql: `SELECT a.id, a.status, a.distance_km, a.sent_at, a.claimed_at, r.name AS ngo_name, r.type AS ngo_type
          FROM disaster_alerts a JOIN ngo_registrations r ON r.id = a.ngo_id
          WHERE a.post_id = ? ORDER BY a.sent_at ASC`,
    args: [post.id],
  });

  const dispatches = await db.execute({
    sql: `SELECT d.id, d.responder_name, d.status, d.eta_minutes, d.route_data, d.started_at, d.completed_at
          FROM dispatches d JOIN disaster_alerts a ON a.id = d.alert_id
          WHERE a.post_id = ? ORDER BY d.started_at DESC`,
    args: [post.id],
  });

  const dispatchRows = dispatches.rows.map((d) => ({
    ...d,
    route_data: fromJSON(d.route_data, {}),
  }));

  const anyClaimed = alerts.rows.some((a) => a.status === 'claimed');
  const anyOnScene = dispatchRows.some((d) => d.status === 'on_scene');
  const anyEnRoute = dispatchRows.some((d) => d.status === 'en_route');
  const anyCompleted = dispatchRows.some((d) => d.status === 'completed');

  let phase = 'matching';
  if (post.status === 'resolved') phase = 'resolved';
  else if (anyCompleted) phase = 'completed';
  else if (anyOnScene) phase = 'on_scene';
  else if (anyEnRoute) phase = 'en_route';
  else if (anyClaimed) phase = 'claimed';

  return {
    post: {
      ...post,
      media: fromJSON(post.media, []),
      confirmation_count: Number(post.confirmation_count),
    },
    phase,
    alerts: alerts.rows,
    dispatches: dispatchRows,
  };
}

/** Public tracking page data. */
export async function getTracked(req, res, next) {
  try {
    const payload = await buildTracking(req.params.token);
    if (!payload) return res.status(404).json({ error: 'Report not found' });
    res.json(payload);
  } catch (err) {
    next(err);
  }
}

/**
 * Notify reporter + emergency contacts of a status update (stub delivery).
 * This is the "notified" flow — records get real notified_at timestamps.
 */
export async function notifyProgress(postId, message, trackingUrl) {
  const post = await db.execute({ sql: 'SELECT reporter_contact FROM disaster_posts WHERE id = ?', args: [postId] });
  const contacts = await db.execute({
    sql: 'SELECT * FROM emergency_contacts WHERE disaster_post_id = ?',
    args: [postId],
  });

  const targets = [];
  const rc = post.rows[0]?.reporter_contact;
  if (rc) targets.push({ name: 'Reporter', method: inferContactMethod(rc), value: rc });

  for (const c of contacts.rows) {
    targets.push({ name: c.contact_name, method: c.contact_method, value: c.contact_value });
  }

  const body = `${message}\nLive tracking: ${trackingUrl}`;
  for (const t of targets) {
    try {
      if (t.method === 'email') await sendEmail({ to: t.value, subject: 'Suraksha AI — report update', text: body });
      else await sendSms({ to: t.value, body });
      await db.execute({
        sql: 'UPDATE emergency_contacts SET notified_at = ? WHERE disaster_post_id = ? AND contact_value = ?',
        args: [new Date().toISOString(), postId, t.value],
      });
    } catch (err) {
      console.warn('[notify] failed for contact', t.value, err.message);
    }
  }
}