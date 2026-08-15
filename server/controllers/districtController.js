import { db, fromJSON } from '../models/db.js';
import { createBroadcast } from '../services/broadcastService.js';
import { emitTo } from '../services/socketBus.js';

export async function districtOverview(req, res, next) {
  try {
    const incidents = await db.execute(
      "SELECT disaster_type, severity_level, COUNT(*) AS n FROM disaster_posts WHERE status = 'active' GROUP BY disaster_type, severity_level"
    );
    const totalPosts = await db.execute('SELECT COUNT(*) AS n FROM disaster_posts');
    const activePosts = await db.execute("SELECT COUNT(*) AS n FROM disaster_posts WHERE status = 'active'");
    const criticalPosts = await db.execute(
      "SELECT COUNT(*) AS n FROM disaster_posts WHERE status = 'active' AND severity_level IN ('severe','critical')"
    );
    const ngos = await db.execute(
      "SELECT COUNT(*) AS n FROM ngo_registrations WHERE verified = 1"
    );
    const teamsDeployed = await db.execute(
      "SELECT COUNT(*) AS n FROM team_live_status WHERE status IN ('en_route','on_scene')"
    );
    const dispatchesActive = await db.execute(
      "SELECT COUNT(*) AS n FROM dispatches WHERE status IN ('en_route','on_scene')"
    );
    // Calls where the in-call AI tool escalate_to_human() flagged a follow-up —
    // surfaced here as a priority item so a real human responder picks it up.
    const escalated = await db.execute(
      `SELECT s.id AS call_session_id, s.session_token, s.suggested_type, s.language,
              s.created_at, s.updated_at,
              (SELECT p.tracking_token FROM call_disaster_links l JOIN disaster_posts p ON p.id = l.disaster_post_id
                WHERE l.call_session_id = s.id ORDER BY l.id DESC LIMIT 1) AS tracking_token
       FROM call_sessions s
       WHERE s.needs_human_escalation = 1
       ORDER BY s.updated_at DESC LIMIT 25`
    );
    res.json({
      oid: req.user.id,
      total_posts: Number(totalPosts.rows[0].n),
      active_posts: Number(activePosts.rows[0].n),
      critical_posts: Number(criticalPosts.rows[0].n),
      verified_ngos: Number(ngos.rows[0].n),
      teams_deployed: Number(teamsDeployed.rows[0].n),
      dispatches_active: Number(dispatchesActive.rows[0].n),
      escalated_calls: escalated.rows,
      active_by_type: incidents.rows,
    });
  } catch (err) {
    next(err);
  }
}

export async function districtIncidents(req, res, next) {
  try {
    const rows = await db.execute(
      `SELECT p.id, p.disaster_type, p.severity_level, p.location_lat, p.location_lng, p.description,
              p.affected_population, p.status, p.confirmation_count, p.is_quick_sos, p.created_at, p.reporter_contact,
              p.tracking_token,
              (SELECT a.id FROM disaster_alerts a WHERE a.post_id = p.id ORDER BY a.id DESC LIMIT 1) AS sent_alert_id,
              (SELECT a.status FROM disaster_alerts a WHERE a.post_id = p.id ORDER BY a.id DESC LIMIT 1) AS sent_alert_status
       FROM disaster_posts p ORDER BY p.created_at DESC LIMIT 50`
    );
    res.json(rows.rows.map((r) => ({ ...r, media: fromJSON(r.media, []) })));
  } catch (err) {
    next(err);
  }
}

export async function districtTeams(req, res, next) {
  try {
    const rows = await db.execute(
      `SELECT t.id, t.ngo_id, r.name AS ngo_name, t.status, t.current_load, t.max_capacity, t.current_lat, t.current_lng, t.updated_at
       FROM team_live_status t JOIN ngo_registrations r ON r.id = t.ngo_id ORDER BY t.updated_at DESC`
    );
    res.json(rows.rows);
  } catch (err) {
    next(err);
  }
}

export async function districtBroadcasts(req, res, next) {
  try {
    const rows = await db.execute(
      `SELECT b.*, p.disaster_type FROM broadcast_alerts b LEFT JOIN disaster_posts p ON p.id = b.incident_id ORDER BY b.sent_at DESC`
    );
    res.json(rows.rows);
  } catch (err) {
    next(err);
  }
}

export async function districtAuditLog(req, res, next) {
  try {
    const rows = await db.execute(
      'SELECT * FROM audit_log ORDER BY created_at DESC LIMIT 50'
    );
    res.json(rows.rows);
  } catch (err) {
    next(err);
  }
}

// District official may verify an NGO registration (Prompt 2 hooks in more here).
export async function verifyNgo(req, res, next) {
  try {
    const { id } = req.params;
    const { verified = true } = req.body;
    const found = await db.execute({ sql: 'SELECT id FROM ngo_registrations WHERE id = ?', args: [id] });
    if (!found.rows.length) return res.status(404).json({ error: 'NGO not found' });
    await db.execute({ sql: 'UPDATE ngo_registrations SET verified = ? WHERE id = ?', args: [verified ? 1 : 0, id] });
    await db.execute({
      sql: `INSERT INTO audit_log (entity_type, entity_id, action, actor_type, actor_id, notes, created_at)
            VALUES ('ngo_registration', ?, ?, 'district_official', ?, ?, ?)`,
      args: [id, verified ? 'ngo_verified' : 'ngo_unverified', req.user.id, 'Changed verification status', new Date().toISOString()],
    });
    res.json({ id, verified });
  } catch (err) {
    next(err);
  }
}

// Approval queue — unverified NGO registrations awaiting district review.
export async function districtNgoQueue(req, res, next) {
  try {
    const rows = await db.execute(
      `SELECT id, name, type, contact_email, contact_phone, service_radius_km,
              headquarters_lat, headquarters_lng, verified
       FROM ngo_registrations ORDER BY verified ASC, id DESC LIMIT 100`
    );
    res.json(rows.rows.map((r) => ({ ...r, specializations: fromJSON(r.specializations, []) })));
  } catch (err) {
    next(err);
  }
}

// Reject an NGO registration (soft-delete by marking verified=0 + audit note).
export async function rejectNgo(req, res, next) {
  try {
    const { id } = req.params;
    const found = await db.execute({ sql: 'SELECT id FROM ngo_registrations WHERE id = ?', args: [id] });
    if (!found.rows.length) return res.status(404).json({ error: 'NGO not found' });
    await db.execute({ sql: 'UPDATE ngo_registrations SET verified = 0 WHERE id = ?', args: [id] });
    await db.execute({
      sql: `INSERT INTO audit_log (entity_type, entity_id, action, actor_type, actor_id, notes, created_at)
            VALUES ('ngo_registration', ?, 'ngo_rejected', 'district_official', ?, ?, ?)`,
      args: [id, req.user.id, 'NGO registration rejected by district', new Date().toISOString()],
    });
    res.json({ id, verified: false, rejected: true });
  } catch (err) {
    next(err);
  }
}

// District updates shelter occupancy (fills up as people arrive).
export async function updateShelterOccupancy(req, res, next) {
  try {
    const { id } = req.params;
    const { current_occupancy, capacity } = req.body;
    const found = await db.execute({ sql: 'SELECT id FROM shelters WHERE id = ?', args: [id] });
    if (!found.rows.length) return res.status(404).json({ error: 'Shelter not found' });

    const fields = [];
    const args = [];
    if (current_occupancy != null) { fields.push('current_occupancy = ?'); args.push(Math.max(0, Number(current_occupancy))); }
    if (capacity != null) { fields.push('capacity = ?'); args.push(Math.max(0, Number(capacity))); }
    if (!fields.length) return res.status(400).json({ error: 'Nothing to update' });
    args.push(id);
    await db.execute({ sql: `UPDATE shelters SET ${fields.join(', ')} WHERE id = ?`, args });

    const row = await db.execute({ sql: 'SELECT * FROM shelters WHERE id = ?', args: [id] });
    res.json(row.rows[0]);
  } catch (err) {
    next(err);
  }
}

// Manual dispatch override — assign a specific NGO to an unclaimed alert.
export async function manualDispatch(req, res, next) {
  try {
    const { alertId } = req.params;
    const { ngo_id } = req.body;
    const alert = await db.execute({
      sql: `SELECT a.id, a.status, a.ngo_id AS current_ngo, p.id AS post_id, p.tracking_token, p.location_lat, p.location_lng, p.disaster_type
            FROM disaster_alerts a JOIN disaster_posts p ON p.id = a.post_id WHERE a.id = ?`,
      args: [alertId],
    });
    const a = alert.rows[0];
    if (!a) return res.status(404).json({ error: 'Alert not found' });
    if (a.status === 'claimed') return res.status(400).json({ error: 'Alert already claimed — cannot override' });

    const ngo = await db.execute({ sql: 'SELECT id, name FROM ngo_registrations WHERE id = ? AND verified = 1', args: [ngo_id] });
    const n = ngo.rows[0];
    if (!n) return res.status(404).json({ error: 'Verified NGO not found' });

    // Repoint the alert to the chosen NGO so their normal claim flow owns it.
    await db.execute({ sql: 'UPDATE disaster_alerts SET ngo_id = ?, status = ? WHERE id = ?', args: [ngo_id, 'sent', alertId] });
    await db.execute({
      sql: `INSERT INTO audit_log (entity_type, entity_id, action, actor_type, actor_id, notes, created_at)
            VALUES ('alert', ?, 'dispatch_override', 'district_official', ?, ?, ?)`,
      args: [alertId, req.user.id, `Manually assigned alert to ${n.name} (NGO #${ngo_id})`, new Date().toISOString()],
    });

    emitTo(`ngo:${ngo_id}`, 'alert:new', {
      alert: { id: Number(alertId), post_id: a.post_id, ngo_id, ngo_name: n.name, status: 'sent' },
      post: {
        id: a.post_id,
        disaster_type: a.disaster_type,
        location_lat: a.location_lat,
        location_lng: a.location_lng,
        tracking_token: a.tracking_token,
        override: true,
      },
    });

    res.json({ alert_id: Number(alertId), ngo_id, ngo_name: n.name, override: true });
  } catch (err) {
    next(err);
  }
}

// Public broadcast composer (SMS/WhatsApp/push/email via broadcastService).
export async function districtCreateBroadcast(req, res, next) {
  try {
    const { incident_id, channel, message_text, recipient_group } = req.body;
    if (!message_text || !String(message_text).trim()) return res.status(400).json({ error: 'Broadcast message is required' });
    const broadcast = await createBroadcast({ incident_id, channel, message_text: String(message_text).trim(), recipient_group, actorId: req.user.id });
    res.status(201).json(broadcast);
  } catch (err) {
    next(err);
  }
}