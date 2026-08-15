import crypto from 'node:crypto';
import { db, fromJSON, toJSON } from '../models/db.js';
import { recordMedia, fileUrl } from '../services/storageService.js';
import { calcRoute } from '../services/routingService.js';
import { analyzeMedia } from '../services/triageService.js';
import { buildTracking, notifyProgress } from './disasterController.js';
import { emitTo, emitAll } from '../services/socketBus.js';

const TRACK_BASE = process.env.CLIENT_TRACK_BASE || 'http://localhost:5173/track';

export async function ngoDashboard(req, res, next) {
  try {
    const ngoId = req.user.id;
    const ngo = await db.execute({
      sql: 'SELECT id, name, type, verified, service_radius_km, headquarters_lat, headquarters_lng, specializations FROM ngo_registrations WHERE id = ?',
      args: [ngoId],
    });
    const profile = ngo.rows[0];
    const alerts = await db.execute({
      sql: `SELECT a.id, a.status, a.distance_km, a.sent_at, a.claimed_at,
                    p.id AS post_id, p.disaster_type, p.severity_level, p.description,
                    p.location_lat, p.location_lng, p.confirmation_count, p.tracking_token, p.media, p.is_quick_sos
            FROM disaster_alerts a JOIN disaster_posts p ON p.id = a.post_id
            WHERE a.ngo_id = ? ORDER BY a.sent_at DESC LIMIT 25`,
      args: [ngoId],
    });
    const team = await db.execute({
      sql: 'SELECT * FROM team_live_status WHERE ngo_id = ? ORDER BY updated_at DESC LIMIT 1',
      args: [ngoId],
    });
    const dispatches = await db.execute({
      sql: `SELECT d.id, d.alert_id, d.responder_name, d.status AS dispatch_status, d.eta_minutes, d.route_data,
                   d.started_at, d.completed_at, d.responder_verification_token, p.id AS post_id, p.disaster_type, p.severity_level
            FROM dispatches d
            JOIN disaster_alerts a ON a.id = d.alert_id
            JOIN disaster_posts p ON p.id = a.post_id
            WHERE d.ngo_id = ? ORDER BY d.started_at DESC LIMIT 10`,
      args: [ngoId],
    });
    const near = await db.execute({
      sql: `SELECT id, disaster_type, severity_level, location_lat, location_lng, confirmation_count, created_at, status
            FROM disaster_posts WHERE status = 'active'
            ORDER BY created_at DESC LIMIT 100`,
      args: [],
    });

    res.json({
      profile: profile ? { ...profile, specializations: fromJSON(profile.specializations, []) } : null,
      alerts: alerts.rows.map((a) => ({ ...a, media: fromJSON(a.media, []) })),
      team_status: team.rows[0] || null,
      dispatches: dispatches.rows.map((d) => ({ ...d, route_data: fromJSON(d.route_data, {}) })),
      active_posts: near.rows,
    });
  } catch (err) {
    next(err);
  }
}

export async function ngoDispatches(req, res, next) {
  const ngoId = req.user.id;
  try {
    const rows = await db.execute({
      sql: `SELECT d.id, d.responder_name, d.status, d.eta_minutes, d.started_at, d.completed_at,
                   d.route_data, p.disaster_type, p.severity_level, p.description AS incident
            FROM dispatches d
            JOIN disaster_alerts a ON a.id = d.alert_id
            JOIN disaster_posts p ON p.id = a.post_id
            WHERE d.ngo_id = ? ORDER BY d.started_at DESC LIMIT 20`,
      args: [ngoId],
    });
    res.json(rows.rows.map((r) => ({ ...r, route_data: fromJSON(r.route_data, {}) })));
  } catch (err) {
    next(err);
  }
}

export async function ngoTeamStatus(req, res, next) {
  try {
    const rows = await db.execute({
      sql: 'SELECT * FROM team_live_status WHERE ngo_id = ? ORDER BY updated_at DESC',
      args: [req.user.id],
    });
    res.json(rows.rows);
  } catch (err) {
    next(err);
  }
}

/**
 * Claim an alert → create a dispatch → compute a smart route + ETA.
 * Emits live updates to the report's tracking room and simulates field updates.
 */
export async function claimAlert(req, res, next) {
  try {
    const { id } = req.params;
    const ngoId = req.user.id;

    const alertRow = await db.execute({
      sql: `SELECT a.id, a.status, a.ngo_id,
                   p.id AS post_id, p.tracking_token, p.location_lat, p.location_lng, p.disaster_type,
                   r.name AS ngo_name, r.headquarters_lat, r.headquarters_lng
            FROM disaster_alerts a
            JOIN disaster_posts p ON p.id = a.post_id
            LEFT JOIN ngo_registrations r ON r.id = a.ngo_id
            WHERE a.id = ? AND a.ngo_id = ?`,
      args: [id, ngoId],
    });
    const alert = alertRow.rows[0];
    if (!alert) return res.status(404).json({ error: 'Alert not found for this NGO' });
    if (alert.status === 'claimed') return res.status(400).json({ error: 'Alert already claimed' });

    const now = new Date().toISOString();
    const verificationToken = `res_verify_${crypto.randomBytes(8).toString('hex')}`;
    const responderName = `Team ${alert.ngo_name} #${Math.floor(1 + Math.random() * 8)}`;

    const route = await calcRoute(
      { lat: alert.headquarters_lat, lng: alert.headquarters_lng },
      { lat: alert.location_lat, lng: alert.location_lng }
    );
    const etaMinutes = Math.max(1, Math.round(route.duration_min));

    const { lastInsertRowid: dispatchIdRaw } = await db.execute({
      sql: `INSERT INTO dispatches (alert_id, ngo_id, team_id, responder_name, responder_verification_token,
            route_data, eta_minutes, status, started_at, completed_at)
            VALUES (?,?,?,?,?,?,?, 'en_route', ?, NULL)`,
      args: [id, ngoId, null, responderName, verificationToken, toJSON(route), etaMinutes, now],
    });
    const dispatchId = Number(dispatchIdRaw);

    await db.execute({
      sql: "UPDATE disaster_alerts SET status = 'claimed', claimed_at = ? WHERE id = ?",
      args: [now, id],
    });
    const teamRow = await db.execute({ sql: 'SELECT id FROM team_live_status WHERE ngo_id = ? ORDER BY updated_at DESC LIMIT 1', args: [ngoId] });
    if (teamRow.rows[0]) {
      await db.execute({
        sql: "UPDATE team_live_status SET status = 'en_route', current_load = current_load + 1, updated_at = ? WHERE id = ?",
        args: [now, teamRow.rows[0].id],
      });
    } else {
      await db.execute({
        sql: `INSERT INTO team_live_status (ngo_id, current_lat, current_lng, status, current_load, max_capacity, updated_at)
              VALUES (?,?,?, 'en_route', 1, 4, ?)`,
        args: [ngoId, alert.headquarters_lat, alert.headquarters_lng, now],
      });
    }

    await db.execute({
      sql: `INSERT INTO audit_log (entity_type, entity_id, action, actor_type, actor_id, notes, created_at)
            VALUES ('dispatch', ?, 'dispatch_created', 'ngo', ?, ?, ?)`,
      args: [dispatchId, ngoId, `Claimed by ${responderName}; ETA ${etaMinutes} min`, now],
    });
    await db.execute({
      sql: `INSERT INTO audit_log (entity_type, entity_id, action, actor_type, actor_id, notes, created_at)
            VALUES ('alert', ?, 'alert_claimed', 'ngo', ?, 'NGO responded to alert', ?)`,
      args: [id, ngoId, now],
    });

    await notifyProgress(alert.post_id, `A rescue team is en route (ETA ~${etaMinutes} min).`, `${TRACK_BASE}/${alert.tracking_token}`);

    const tracking = await buildTracking(alert.tracking_token);
    emitTo(`track:${alert.tracking_token}`, 'report:update', {
      type: 'claimed', ...tracking, message: `A rescue team is en route (ETA ~${etaMinutes} min)`,
    });

    // Simulated live field updates over Socket.IO.
    scheduleLiveUpdates(ngoId, alert, id, 'victims_reported', '12 more people reported trapped', 4000);
    scheduleLiveUpdates(ngoId, alert, id, 'scene_recon', 'Team reports road access partly blocked, diverting', 9000);

    res.status(201).json({
      dispatch_id: dispatchId,
      responder_name: responderName,
      responder_verification_token: verificationToken,
      status: 'en_route',
      eta_minutes: etaMinutes,
      route,
      tracking,
    });
  } catch (err) {
    next(err);
  }
}

function scheduleLiveUpdates(ngoId, alert, alertId, type, message, delay) {
  setTimeout(() => {
    emitTo(`ngo:${ngoId}`, 'alert:live', { alert_id: alertId, type, message, at: new Date().toISOString() });
    if (alert.tracking_token) {
      emitTo(`track:${alert.tracking_token}`, 'report:update', {
        type: 'live', message, live_message: message, at: new Date().toISOString(),
      });
    }
  }, delay);
}

/** Advance a dispatch (en_route → on_scene → completed) with live tracking pushes. */
export async function advanceDispatch(req, res, next) {
  try {
    const { id } = req.params;
    const ngoId = req.user.id;
    const order = ['en_route', 'on_scene', 'completed'];

    const row = await db.execute({
      sql: `SELECT d.*, a.post_id, p.tracking_token
            FROM dispatches d JOIN disaster_alerts a ON a.id = d.alert_id
            JOIN disaster_posts p ON p.id = a.post_id
            WHERE d.id = ? AND d.ngo_id = ?`,
      args: [id, ngoId],
    });
    const dispatch = row.rows[0];
    if (!dispatch) return res.status(404).json({ error: 'Dispatch not found' });

    const idx = order.indexOf(dispatch.status);
    const nextStatus = idx >= 0 && idx < order.length - 1 ? order[idx + 1] : dispatch.status;

    const now = new Date().toISOString();
    await db.execute({
      sql: 'UPDATE dispatches SET status = ?, completed_at = CASE WHEN ? = \'completed\' THEN ? ELSE completed_at END WHERE id = ?',
      args: [nextStatus, nextStatus, now, id],
    });

    await db.execute({
      sql: `INSERT INTO audit_log (entity_type, entity_id, action, actor_type, actor_id, notes, created_at)
            VALUES ('dispatch', ?, 'dispatch_status_changed', 'ngo', ?, ?, ?)`,
      args: [id, ngoId, `Status → ${nextStatus}`, now],
    });

    const tracking = await buildTracking(dispatch.tracking_token);
    emitTo(`track:${dispatch.tracking_token}`, 'report:update', { type: nextStatus, ...tracking });

    if (nextStatus === 'completed') {
      await notifyProgress(dispatch.post_id, 'Rescue completed. Stay safe.', `${TRACK_BASE}/${dispatch.tracking_token}`);
    }
    res.json({ id, status: nextStatus });
  } catch (err) {
    next(err);
  }
}

/** Victim triage: accept a photo/video for a post, run (mock) CV, store results. */
export async function triagePost(req, res, next) {
  try {
    const { id } = req.params;
    const ngoId = req.user.id;
    const post = await db.execute({ sql: 'SELECT id, location_lat, location_lng FROM disaster_posts WHERE id = ?', args: [id] });
    if (!post.rows[0]) return res.status(404).json({ error: 'Post not found' });
    const p = post.rows[0];

    let mediaUrl = null;
    let fileType = 'photo';
    if (req.files?.photos?.length) mediaUrl = fileUrl(req.files.photos[0].filename);
    else if (req.files?.video?.length) {
      mediaUrl = fileUrl(req.files.video[0].filename);
      fileType = 'video';
    }
    if (!mediaUrl) return res.status(400).json({ error: 'Attach a photo or video for triage' });

    await recordMedia({ uploaded_by: `ngo:${ngoId}`, file_type: fileType, storage_url: mediaUrl, linked_to: id });

    const result = await analyzeMedia({ incidentLat: p.location_lat, incidentLng: p.location_lng, mediaUrl });
    const now = new Date().toISOString();

    const victims = [];
    for (const v of result.victims) {
      const { lastInsertRowid: triageId } = await db.execute({
        sql: `INSERT INTO victim_triage_records (post_id, victim_reference, severity, estimated_lat, estimated_lng, detected_at, assigned_team_id)
              VALUES (?,?,?,?,?,?,?)`,
        args: [id, v.victim_reference, v.severity, v.estimated_lat, v.estimated_lng, now, ngoId],
      });
      victims.push({ id: Number(triageId), ...v });
    }

    const notes = `CV mock produced ${victims.length} victims`;
    await db.execute({
      sql: `INSERT INTO audit_log (entity_type, entity_id, action, actor_type, actor_id, notes, created_at)
            VALUES ('disaster_post', ?, 'triage_analyzed', 'ngo', ?, ?, ?)`,
      args: [id, ngoId, notes, now],
    });

    emitAll('triage:new', { post_id: id, victims });
    res.json({ media_url: mediaUrl, victims });
  } catch (err) {
    next(err);
  }
}

/** Prioritized victim list for a post (critical first). */
export async function getTriage(req, res, next) {
  try {
    const { id } = req.params;
    const rows = await db.execute({
      sql: `SELECT * FROM victim_triage_records WHERE post_id = ? ORDER BY
              CASE severity WHEN 'critical' THEN 0 WHEN 'moderate' THEN 1 ELSE 2 END, id ASC`,
      args: [id],
    });
    res.json(rows.rows);
  } catch (err) {
    next(err);
  }
}