import crypto from 'node:crypto';
import { db, fromJSON, toJSON } from '../models/db.js';
import { recordMedia, fileUrl } from './storageService.js';
import { matchAndAlert } from './matchingService.js';

const LANGUAGES = ['en', 'hi', 'bn', 'ta', 'te', 'mr', 'kn'];
const TYPES = ['flood', 'earthquake', 'landslide', 'cyclone', 'fire', 'other'];
const SEVERITIES = ['minor', 'moderate', 'severe', 'critical'];

export function makeTrackingToken() {
  return `trk_${crypto.randomBytes(6).toString('hex')}`;
}

function inferContactMethod(value) {
  return /[^@\s]+@[^@\s]+\.[^@\s]+/.test(value) ? 'email' : 'phone';
}

function isQuickSos(value) {
  return value === 'true' || value === true || value === 1;
}

/**
 * Insert uploaded media (photos/video) for a disaster post and return URLs.
 * Reused by every emergency entry path (form, Quick SOS, voice, AI call).
 */
async function saveUploadedMedia({ files, postId, uploadedBy }) {
  const urls = [];
  const photos = files?.photos || [];
  const videos = files?.video || [];
  for (const f of photos) {
    const url = fileUrl(f.filename);
    urls.push(url);
    await recordMedia({ uploaded_by: uploadedBy, file_type: 'photo', storage_url: url, linked_to: postId });
  }
  for (const f of videos) {
    const url = fileUrl(f.filename);
    urls.push(url);
    await recordMedia({ uploaded_by: uploadedBy, file_type: 'video', storage_url: url, linked_to: postId });
  }
  return urls;
}

/**
 * Shared emergency-report pipeline used by the normal form, Quick SOS, the
 * voice line and the AI emergency call tool. Persists the post, optional
 * emergency contacts, audit trail, media, and runs automatic NGO matching —
 * exactly once for every entry path.
 *
 * @param {object} opts
 * @param {string} opts.disaster_type
 * @param {string} opts.severity_level
 * @param {number|string} opts.lat
 * @param {number|string} opts.lng
 * @param {string} opts.description        English-translated text
 * @param {string} opts.language           Original caller language
 * @param {string} [opts.reporter_contact]
 * @param {Array|string} [opts.emergency_contacts]
 * @param {number|string} [opts.affected_population]
 * @param {boolean|string|number} [opts.is_quick_sos]
 * @param {string} [opts.session_id]
 * @param {string} [opts.citizen_id]
 * @param {object} [opts.files]            multer files (photos/video)
 * @param {string} [opts.source]           form | quick_sos | voice | ai_call | direct
 * @param {number} [opts.directNgoId]      when set, alert ONLY this NGO (citizen-selected targeted alert)
 * @param {string} [opts.auditAction]      default 'report_created'
 */
export async function createEmergency({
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
  files,
  source = 'form',
  directNgoId = null,
  auditAction,
}) {
  const type = TYPES.includes(disaster_type) ? disaster_type : 'other';
  const quickSos = isQuickSos(is_quick_sos);
  const severity = quickSos
    ? 'severe'
    : SEVERITIES.includes(severity_level) ? severity_level : 'moderate';
  const lang = LANGUAGES.includes(language) ? language : 'en';
  const contact = reporter_contact ? String(reporter_contact).trim() : null;

  const now = new Date().toISOString();
  const postLat = Number(lat);
  const postLng = Number(lng);
  if (!postLat || !postLng || Math.abs(postLat) > 90 || Math.abs(postLng) > 180) {
    const err = new Error('A valid location is required');
    err.status = 400;
    throw err;
  }

  // Collision-safe unique tracking token (disaster_posts.tracking_token is UNIQUE).
  let token = null;
  let postId = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    token = makeTrackingToken();
    try {
      const { lastInsertRowid } = await db.execute({
        sql: `INSERT INTO disaster_posts
          (citizen_id, reporter_contact, disaster_type, severity_level, location_lat, location_lng,
           description, media, affected_population, status, confirmation_count, tracking_token, is_quick_sos, created_at)
          VALUES (?,?,?,?,?,?,?,?,?, 'active', 0, ?, ?, ?)`,
        args: [
          citizen_id ? Number(citizen_id) : null,
          contact,
          type,
          severity,
          postLat,
          postLng,
          description || '',
          toJSON([]),
          affected_population ? Number(affected_population) : null,
          token,
          quickSos ? 1 : 0,
          now,
        ],
      });
      postId = Number(lastInsertRowid);
      break;
    } catch (err) {
      if (err?.message?.includes('UNIQUE')) continue;
      throw err;
    }
  }
  if (!postId) {
    const err = new Error('Could not allocate a unique tracking token. Please retry.');
    err.status = 500;
    throw err;
  }

  // Optional emergency contacts — stored now, auto-notified as the report progresses.
  let contacts = [];
  try {
    contacts = emergency_contacts
      ? typeof emergency_contacts === 'string' ? JSON.parse(emergency_contacts) : emergency_contacts
      : [];
  } catch {
    contacts = [];
  }
  for (const c of contacts.slice(0, 2)) {
    const value = c?.contact_value ? String(c.contact_value).trim() : null;
    if (!value) continue;
    await db.execute({
      sql: `INSERT INTO emergency_contacts (disaster_post_id, contact_name, contact_method, contact_value, notified_at)
            VALUES (?,?,?,?,NULL)`,
      args: [postId, c?.contact_name || null, c?.contact_method || inferContactMethod(value), value],
    });
  }

  // Media (photos/video) → media_files + post.media JSON.
  const urls = await saveUploadedMedia({ files, postId, uploadedBy: `citizen:${session_id || 'anon'}` });
  if (urls.length) {
    await db.execute({ sql: 'UPDATE disaster_posts SET media = ? WHERE id = ?', args: [toJSON(urls), postId] });
  }

  await db.execute({
    sql: `INSERT INTO audit_log (entity_type, entity_id, action, actor_type, actor_id, notes, created_at)
          VALUES ('disaster_post', ?, ?, 'system', ?, ?, ?)`,
    args: [postId, auditAction || (quickSos ? 'quick_sos_created' : 'report_created'), null,
      `Anonymous ${type} report via ${source} at ${postLat},${postLng} (translated from ${lang})`, now],
  });

  const post = {
    id: postId,
    disaster_type: type,
    severity_level: severity,
    description: description || '',
    location_lat: postLat,
    location_lng: postLng,
    tracking_token: token,
    confirmation_count: 0,
  };

  let alerts;
  if (directNgoId) {
    // Citizen-selected targeted alert — notify exactly this NGO.
    const ngo = await db.execute({
      sql: `SELECT id, name FROM ngo_registrations WHERE id = ? AND verified = 1`,
      args: [Number(directNgoId)],
    });
    if (ngo.rows[0]) {
      await db.execute({
        sql: `INSERT INTO disaster_alerts (post_id, ngo_id, status, sent_at) VALUES (?,?, 'sent', ?)`,
        args: [postId, Number(directNgoId), now],
      });
      alerts = [{ id: null, ngo_name: ngo.rows[0].name, distance_km: null }];
    } else {
      alerts = [];
    }
  } else {
    // Automatic NGO matching + alert dispatch (form, Quick SOS, voice, AI call).
    alerts = await matchAndAlert({ post });
  }

  return {
    post_id: postId,
    tracking_token: token,
    tracking_url: `/track/${token}`,
    alerts_dispatched: alerts.map((a) => ({ id: a.id, ngo_name: a.ngo_name, distance_km: a.distance_km })),
  };
}
