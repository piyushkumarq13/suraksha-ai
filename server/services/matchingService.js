import { db, fromJSON } from '../models/db.js';
import { haversineKm, boundingBox } from './geoUtils.js';
import { emitTo } from './socketBus.js';

// Tunable matching constants.
export const MATCH_RADIUS_KM = 10;   // default search radius
export const MAX_ALERTS = 4;         // cap on alerts created per post
export const MIN_CONFIRMATIONS = 2;  // alerts only surface once crowd-verified enough (heuristic)

// Specializations each disaster type needs. "medical cluster" is added whenever
// a disaster likely involves injuries.
const MEDICAL = ['medical_triage', 'critical_care', 'ambulance', 'medical_aid'];

const SPECIALIZATION_MAP = {
  flood: ['flood_rescue', 'evacuation', 'search_and_rescue'],
  earthquake: ['search_and_rescue', 'collapsed_structure', 'heavy_lifting', 'debris_search'],
  landslide: ['landslide_response', 'debris_search', 'heavy_lifting'],
  cyclone: ['cyclone_evacuation', 'flood_rescue', 'shelter_management'],
  fire: ['fire_response', 'hazmat', 'collapsed_structure'],
  other: [],
};

function requiredSpecializations(disasterType) {
  const base = SPECIALIZATION_MAP[disasterType] || [];
  const injuries = ['flood', 'earthquake', 'landslide', 'cyclone', 'fire'];
  return injuries.includes(disasterType) ? [...base, ...MEDICAL] : base;
}

async function fetchTeamAvailability(ngoIds) {
  if (!ngoIds.length) return new Map();
  const placeholders = ngoIds.map(() => '?').join(',');
  const rows = await db.execute({
    sql: `SELECT ngo_id, status, current_load, max_capacity
          FROM team_live_status WHERE ngo_id IN (${placeholders})`,
    args: ngoIds,
  });
  const map = new Map();
  for (const r of rows.rows) {
    const prev = map.get(r.ngo_id);
    // Keep the most "idle / lowest-load" record as availability signal.
    const load = r.current_load || 0;
    if (!prev || load < prev.current_load) map.set(r.ngo_id, r);
  }
  return map;
}

/**
 * Rank candidate NGOs for an incident and persist alerts.
 * Returns the created alerts (each with the joined post + ngo data).
 *
 * @param {object} opts
 * @param {number} [opts.radiusKm]  override the default search radius (used by
 *                                   the in-call send_alert_to_nearby_ngos tool)
 * @param {number[]} [opts.excludeNgoIds] NGOs already alerted for this post, so a
 *                                   re-alert mid-call never duplicates a team.
 */
export async function matchAndAlert({ post, io = null, force = false, radiusKm, excludeNgoIds = [] }) {
  const { location_lat, location_lng, disaster_type, id: postId, tracking_token } = post;
  const searchRadiusKm = radiusKm && Number(radiusKm) > 0 ? Number(radiusKm) : MATCH_RADIUS_KM;

  const box = boundingBox(location_lat, location_lng, searchRadiusKm);
  const rows = await db.execute({
    sql: `SELECT id, name, type, specializations, service_radius_km,
                 headquarters_lat, headquarters_lng
          FROM ngo_registrations
          WHERE verified = 1
            AND headquarters_lat BETWEEN ? AND ?
            AND headquarters_lng BETWEEN ? AND ?`,
    args: [box.minLat, box.maxLat, box.minLng, box.maxLng],
  });

  const required = requiredSpecializations(disaster_type);
  const availability = await fetchTeamAvailability(rows.rows.map((r) => r.id));
  const now = new Date().toISOString();
  const skip = new Set(excludeNgoIds.map(Number));

  const scored = [];
  for (const ngo of rows.rows) {
    if (ngo.headquarters_lat == null || ngo.headquarters_lng == null) continue;
    if (skip.has(Number(ngo.id))) continue; // never re-alert the same team twice
    const distance = haversineKm(location_lat, location_lng, ngo.headquarters_lat, ngo.headquarters_lng);
    const cap = Math.min(searchRadiusKm, ngo.service_radius_km ? Number(ngo.service_radius_km) : searchRadiusKm);
    if (distance > cap) continue;

    const specs = fromJSON(ngo.specializations, []);
    const matched = required.filter((s) => specs.includes(s));
    const fit = required.length === 0 ? 1 : matched.length / required.length;

    const team = availability.get(ngo.id);
    const availabilityScore = team ? Math.max(0, 1 - (team.current_load || 0) / Math.max((team.max_capacity || 1), 1)) : 0.85;
    const distanceScore = Math.max(0, 1 - distance / searchRadiusKm);

    // Composite: distance > availability > specialization fit.
    const score = 0.45 * distanceScore + 0.3 * availabilityScore + 0.25 * fit;
    scored.push({ ngo, distance, fit, matched, score });
  }

  scored.sort((a, b) => (a.score === b.score ? a.distance - b.distance : b.score - a.score));
  const top = scored.slice(0, MAX_ALERTS);

  const created = [];
  for (const s of top) {
    const { lastInsertRowid: alertId } = await db.execute({
      sql: `INSERT INTO disaster_alerts (post_id, ngo_id, distance_km, status, sent_at, claimed_at)
            VALUES (?,?,?, 'sent', ?, NULL)`,
      args: [postId, s.ngo.id, Number(s.distance.toFixed(2)), now],
    });

    await db.execute({
      sql: `INSERT INTO audit_log (entity_type, entity_id, action, actor_type, actor_id, notes, created_at)
            VALUES ('alert', ?, 'alert_dispatched', 'system', NULL, ?, ?)`,
      args: [Number(alertId), `Matched to ${s.ngo.name} (${Number(s.distance.toFixed(2))} km, score ${s.score.toFixed(2)})`, now],
    });

    created.push({
      id: Number(alertId),
      post_id: postId,
      ngo_id: s.ngo.id,
      ngo_name: s.ngo.name,
      distance_km: Number(s.distance.toFixed(2)),
      fit: s.fit,
      score: Number(s.score.toFixed(3)),
      status: 'sent',
    });
  }

  // Push each alert instantly to the target NGO's room.
  for (const alert of created) {
    emitTo(`ngo:${alert.ngo_id}`, 'alert:new', {
      alert,
      post: {
        id: postId,
        disaster_type,
        severity_level: post.severity_level,
        description: post.description,
        location_lat,
        location_lng,
        tracking_token,
        confirmation_count: post.confirmation_count || 0,
      },
    });
  }

  return created;
}