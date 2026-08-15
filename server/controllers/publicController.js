import { db, fromJSON } from '../models/db.js';
import { buildTracking } from './disasterController.js';
import { getRiskOverview } from '../services/riskDataService.js';
import { chatWithAssistant, getConversation } from '../services/assistantService.js';
import { createEmergency } from '../services/emergencyService.js';

// Public trust/impact stats for the landing page. No auth.
export async function getPublicStats(req, res, next) {
  try {
    const incidents = await db.execute(
      "SELECT COUNT(*) AS n FROM disaster_posts WHERE status IN ('active','resolved')"
    );
    const active = await db.execute("SELECT COUNT(*) AS n FROM disaster_posts WHERE status = 'active'");
    const verifiedNgos = await db.execute('SELECT COUNT(*) AS n FROM ngo_registrations WHERE verified = 1');
    const claimTime = await db.execute(
      `SELECT AVG((julianday(claimed_at) - julianday(sent_at)) * 1440) AS avg_min
       FROM disaster_alerts WHERE claimed_at IS NOT NULL`
    );
    const shelters = await db.execute('SELECT COUNT(*) AS n FROM shelters WHERE verified = 1');

    res.json({
      total_incidents_responded: Number(incidents.rows[0].n),
      active_incidents: Number(active.rows[0].n),
      verified_ngos: Number(verifiedNgos.rows[0].n),
      avg_claim_time_min: claimTime.rows[0].avg_min != null ? Math.round(Number(claimTime.rows[0].avg_min)) : null,
      verified_shelters: Number(shelters.rows[0].n),
    });
  } catch (err) {
    next(err);
  }
}

// Public list of shelters. No auth.
export async function getShelters(req, res, next) {
  try {
    const rows = await db.execute(
      'SELECT id, name, location_lat, location_lng, capacity, current_occupancy, contact_phone, verified FROM shelters ORDER BY verified DESC, name ASC'
    );
    res.json(rows.rows.map((r) => ({
      ...r,
      available_capacity: Math.max(0, (r.capacity || 0) - (r.current_occupancy || 0)),
    })));
  } catch (err) {
    next(err);
  }
}

// Public shareable tracking lookup by token. No auth.
// (Delegates to the same payload builder the live Socket.IO pushes use.)
export async function getTrackedReport(req, res, next) {
  try {
    const payload = await buildTracking(req.params.token);
    if (!payload) return res.status(404).json({ error: 'Report not found' });
    res.json(payload);
  } catch (err) {
    next(err);
  }
}

// Live risk feed for the public heatmap. No auth.
export async function getRiskFeed(req, res, next) {
  try {
    const { lat, lng, radius } = req.query;
    const data = await getRiskOverview({
      lat: lat ? Number(lat) : undefined,
      lng: lng ? Number(lng) : undefined,
      radiusKm: radius ? Number(radius) : undefined,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
}

// QR / link verification for a deployed rescue team. No auth — the token IS the
// credential (sent to the responder in their dispatch manifest).
export async function verifyResponder(req, res, next) {
  try {
    const { token } = req.params;
    const rows = await db.execute({
      sql: `SELECT d.id, d.alert_id, d.ngo_id, d.responder_name, d.eta_minutes, d.status,
                   r.name AS ngo_name, r.contact_phone,
                   p.disaster_type, p.location_lat, p.location_lng, p.tracking_token, p.created_at
            FROM dispatches d
            JOIN ngo_registrations r ON r.id = d.ngo_id
            JOIN disaster_alerts a ON a.id = d.alert_id
            JOIN disaster_posts p ON p.id = a.post_id
            WHERE d.responder_verification_token = ?`,
      args: [token],
    });
    const row = rows.rows[0];
    if (!row) return res.status(404).json({ error: 'Invalid verification token' });
    res.json({
      verified: true,
      dispatch_id: row.id,
      responder_name: row.responder_name,
      ngo_name: row.ngo_name,
      ngo_contact: row.contact_phone,
      eta_minutes: row.eta_minutes,
      dispatch_status: row.status,
      incident: {
        id: row.alert_id,
        disaster_type: row.disaster_type,
        location_lat: row.location_lat,
        location_lng: row.location_lng,
        tracking_url: `/track/${row.tracking_token}`,
      },
      verified_at: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

// Chat with the in-app assistant. No auth — conversations are keyed by an
// anonymous session id sent by the client.
export async function assistantChat(req, res, next) {
  try {
    const { message, session_id, lat, lng } = req.body;
    if (!message || !String(message).trim()) return res.status(400).json({ error: 'Message is required' });
    const result = await chatWithAssistant({
      message: String(message).trim(),
      senderId: session_id || 'anon',
      lat: lat ? Number(lat) : undefined,
      lng: lng ? Number(lng) : undefined,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function assistantHistory(req, res, next) {
  try {
    const messages = await getConversation({ senderId: req.query.session_id || 'anon', limit: 50 });
    res.json({ messages });
  } catch (err) {
    next(err);
  }
}

// Public transparency payload — every fact the trust page reports is computed
// live from real platform data (no hard-coded numbers).
export async function getImpact(req, res, next) {
  try {
    const incidents = await db.execute("SELECT COUNT(*) AS n FROM disaster_posts WHERE status IN ('active','resolved')");
    const resolved = await db.execute("SELECT COUNT(*) AS n FROM disaster_posts WHERE status = 'resolved'");
    const active = await db.execute("SELECT COUNT(*) AS n FROM disaster_posts WHERE status = 'active'");
    const verifiedNgos = await db.execute('SELECT COUNT(*) AS n FROM ngo_registrations WHERE verified = 1');
    const pendingNgos = await db.execute('SELECT COUNT(*) AS n FROM ngo_registrations WHERE verified = 0');
    const shelters = await db.execute('SELECT COUNT(*) AS n FROM shelters WHERE verified = 1');
    const occupancy = await db.execute(
      `SELECT COALESCE(SUM(capacity),0) AS cap, COALESCE(SUM(current_occupancy),0) AS occ FROM shelters WHERE verified = 1`
    );
    const avgClaim = await db.execute(
      `SELECT AVG((julianday(claimed_at) - julianday(sent_at)) * 1440) AS avg_min
       FROM disaster_alerts WHERE claimed_at IS NOT NULL`
    );
    const alertsSent = await db.execute('SELECT COUNT(*) AS n FROM disaster_alerts');
    const dispatches = await db.execute('SELECT COUNT(*) AS n FROM dispatches');
    const dispatchesCompleted = await db.execute("SELECT COUNT(*) AS n FROM dispatches WHERE status = 'completed'");
    const conversations = await db.execute("SELECT COUNT(DISTINCT conversation_id) AS n FROM chat_messages WHERE sender_type = 'citizen'");
    const broadcasts = await db.execute('SELECT COUNT(*) AS n FROM broadcast_alerts');

    res.json({
      total_incidents: Number(incidents.rows[0].n),
      active_incidents: Number(active.rows[0].n),
      resolved_incidents: Number(resolved.rows[0].n),
      verified_ngos: Number(verifiedNgos.rows[0].n),
      pending_ngos: Number(pendingNgos.rows[0].n),
      verified_shelters: Number(shelters.rows[0].n),
      shelter_capacity: Number(occupancy.rows[0].cap),
      shelter_occupancy: Number(occupancy.rows[0].occ),
      shelter_slots_free: Math.max(0, Number(occupancy.rows[0].cap) - Number(occupancy.rows[0].occ)),
      avg_claim_time_min: avgClaim.rows[0].avg_min != null ? Math.round(Number(avgClaim.rows[0].avg_min)) : null,
      alerts_sent: Number(alertsSent.rows[0].n),
      dispatches: Number(dispatches.rows[0].n),
      dispatches_completed: Number(dispatchesCompleted.rows[0].n),
      citizen_assistant_conversations: Number(conversations.rows[0].n),
      public_broadcasts: Number(broadcasts.rows[0].n),
      generated_at: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

// All verified NGO contact details for the public directory. No auth.
export async function getPublicNgos(req, res, next) {
  try {
    const rows = await db.execute(
      `SELECT id, name, type, service_radius_km, headquarters_lat, headquarters_lng, contact_phone, verified
       FROM ngo_registrations WHERE verified = 1 ORDER BY name ASC`
    );
    res.json(rows.rows.map((r) => ({ ...r, specializations: fromJSON(r.specializations, []) })));
  } catch (err) {
    next(err);
  }
}

/**
 * Per-NGO targeted alert from the "Contact Nearby NGOs" directory. The citizen
 * chooses one verified NGO and this raises an emergency report that alerts only
 * that organisation. Anonymous.
 */
export async function createDirectAlert(req, res, next) {
  try {
    const {
      ngoId, disaster_type = 'other', severity_level = 'severe',
      lat, lng, description, language,
    } = req.body || {};
    if (!ngoId) return res.status(400).json({ error: 'ngoId is required' });
    if (!lat || !lng) return res.status(400).json({ error: 'lat and lng are required' });

    const created = await createEmergency({
      disaster_type,
      severity_level,
      lat,
      lng,
      description: description || `Targeted alert to a chosen NGO`,
      language: language || 'en',
      is_quick_sos: true,
      session_id: req.body?.session_id || null,
      source: 'direct_alert',
      directNgoId: ngoId,
      auditAction: 'direct_alert_created',
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
}