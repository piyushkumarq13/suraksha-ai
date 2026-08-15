/**
 * Routing service — computes a road route + duration between two points.
 *
 * Default: OSRM demo server (free, no key) for real turn-by-turn geometry, with a
 * realistic linear mock fallback when the public server is unreachable.
 *
 * PRODUCTION: plug in a keyed provider (Mapbox Directions / Google Directions /
 * OSRM self-hosted) and weight the route with live traffic and flood-hazard data.
 * The `extraHazards` param is where flood-hazard layers would come in.
 */
import { haversineKm } from './geoUtils.js';

const OSRM_BASE = 'https://router.project-osrm.org';
const SPEED_KMH_URBAN = 28;

function mockRoute(from, to) {
  const distanceKm = haversineKm(from.lat, from.lng, to.lat, to.lng);
  const durationMin = Math.max(1, (distanceKm / SPEED_KMH_URBAN) * 60);
  // A couple of intermediate waypoints on a plausible path.
  const waypoints = [
    [from.lat, from.lng],
    [(from.lat + to.lat) / 2 - 0.004, (from.lng + to.lng) / 2 + 0.006],
    [to.lat, to.lng],
  ];
  return {
    distance_km: Number(distanceKm.toFixed(2)),
    duration_min: Number(durationMin.toFixed(1)),
    steps: [
      { instruction: 'Head out of the deployment base', distance_km: NaN },
      { instruction: 'Proceed along the main road', distance_km: NaN },
      { instruction: 'Arrive at the incident', distance_km: NaN },
    ],
    waypoints,
    source: 'mock',
  };
}

/**
 * @param from { lat, lng } — departing point (NGO headquarters / team position)
 * @param to   { lat, lng } — incident location
 * @returns route object { distanceKm, duration_min, steps, waypoints, hazards, source }
 */
export async function calcRoute(from, to, extra = {}) {
  let route;
  try {
    const url = `${OSRM_BASE}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&steps=true&geometries=geojson`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`osrm http ${res.status}`);
    const data = await res.json();
    if (!data.routes?.length) throw new Error('osrm empty');
    const r = data.routes[0];
    route = {
      distanceKm: Number((r.distance / 1000).toFixed(2)),
      duration_min: Number((r.duration / 60).toFixed(1)),
      steps: r.legs.flatMap((l) =>
        l.steps.map((s) => ({
          instruction: s.maneuver?.type || 'Continue',
          distance_km: s.distance ? Number((s.distance / 1000).toFixed(2)) : 0,
          name: s.name || '',
        }))
      ),
      waypoints: r.geometry?.coordinates?.map(([lng, lat]) => [lat, lng]) || [],
      source: 'osrm',
    };
  } catch (err) {
    console.warn(`[routing] fallback to mock (${err.message})`);
    route = mockRoute(from, to);
  }

  // Mock hazard markers along the route. Real implementation would intersect the
  // route geometry with live flood depth layers / blocked-road feeds.
  const hazards = [
    `${route.distanceKm > 3 ? 'Road partially flooded' : 'Water on shoulder'} — proceed with caution`,
    'Slow traffic near the approach road',
  ];

  return { ...route, hazards };
}