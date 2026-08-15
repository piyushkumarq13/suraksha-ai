import { db } from '../models/db.js';
import { haversineKm } from './geoUtils.js';

/**
 * Real-time risk / hazard feed used by the live heatmap.
 *
 * This is a deterministic mock so the demo needs no third-party accounts.
 * Production drop-ins (keep commented):
 *
 * 1) IMD/rainfall: GeoJSON from the Indian Meteorological Department API, or a
 *    hosted feed like https://api.open-meteo.com/v1/forecast with
 *    `hourly=precipitation,severe_wind_gust` to build a live risk grid.
 * 2) Seismic: USGS Earthquake Hazards feed
 *    `https://earthquake.usgs.gov/earthquake/feed/v1.0/geojson.php?type=all_day`
 *    returns GeoJSON we can project onto the district bbox and score.
 * 3) Custom provider plugin: implement `fetchRiskLayers(bbox)` and register it
 *    here; everything downstream (scoring, heatmap, alerts) is agnostic.
 */

export const RISK_TYPES = ['rainfall', 'seismic'];

// India-wide hot zones used by the mock (always inside the demo bbox).
const RAIN_BASINS = [
  { lat: 26.85, lng: 80.95, intensity: 0.62 },  // Lucknow city core (demo hub)
  { lat: 26.76, lng: 80.88, intensity: 0.78 },  // Lucknow south-west outskirts
  { lat: 27.02, lng: 81.05, intensity: 0.5 },   // North of Lucknow (Gomti river belt)
  { lat: 26.62, lng: 81.13, intensity: 0.66 },  // Lucknow south-east (Kanpur road)
  { lat: 26.92, lng: 80.78, intensity: 0.42 },  // Lucknow west (Sitapur road)
  { lat: 26.8, lng: 81.02, intensity: 0.55 },   // Hazratganj / Ambedkar Nagar
  { lat: 13.08, lng: 80.27, intensity: 0.62 },  // Chennai coast (legacy)
  { lat: 18.98, lng: 72.83, intensity: 0.95 },  // Mumbai coastal
  { lat: 22.57, lng: 88.36, intensity: 0.82 },  // Kolkata delta
  { lat: 26.18, lng: 91.75, intensity: 0.7 },   // Guwahati
  { lat: 15.35, lng: 74.99, intensity: 0.55 },  // Goa coast
  { lat: 21.15, lng: 79.08, intensity: 0.45 },  // Nagpur region
];

const FAULT_LINES = [
  { lat: 26.9, lng: 80.94, intensity: 0.48 },   // Lucknow seismic belt (demo hub)
  { lat: 26.71, lng: 81.1, intensity: 0.35 },   // South-east Lucknow
  { lat: 27.05, lng: 80.84, intensity: 0.4 },   // North-west Lucknow
  { lat: 12.92, lng: 80.19, intensity: 0.45 },  // Southern peninsular (legacy)
  { lat: 30.05, lng: 78.82, intensity: 0.88 },  // Uttarakhand
  { lat: 26.75, lng: 94.22, intensity: 0.9 },   // Arunachal
  { lat: 23.15, lng: 72.67, intensity: 0.5 },   // Gujarat Kutch
  { lat: 20.15, lng: 85.52, intensity: 0.4 },   // Odisha coast
];

function makeEntry({ lat, lng, type, intensity, source }) {
  return {
    type,
    lat: Number(lat),
    lng: Number(lng),
    intensity: Number(intensity.toFixed(2)),
    source,
    captured_at: new Date().toISOString(),
  };
}

/**
 * Deterministic mock risk layers (rainfall + seismic) covering the bbox.
 * `timeSeed` lets tests pin values; defaults to the current minute.
 */
export async function fetchRiskLayers({ minLat, minLng, maxLat, maxLng, timeSeed = Date.now() }) {
  const minute = Math.floor(timeSeed / 60000);
  const entries = [];

  for (const basin of RAIN_BASINS) {
    if (basin.lat < minLat || basin.lat > maxLat || basin.lng < minLng || basin.lng > maxLng) continue;
    // Slow seasonal undulation + tiny jitter so the layer animates.
    const wave = 0.6 + 0.4 * Math.sin(minute / 3 + basin.lat);
    entries.push(makeEntry({ ...basin, intensity: basin.intensity * wave, type: 'rainfall', source: 'mock-imd-rainfall' }));
  }
  for (const fault of FAULT_LINES) {
    if (fault.lat < minLat || fault.lat > maxLat || fault.lng < minLng || fault.lng > maxLng) continue;
    entries.push(makeEntry({ ...fault, intensity: fault.intensity, type: 'seismic', source: 'mock-usgs-earthquake' }));
  }
  return entries;
}

/**
 * Public aggregate for the dashboard: heatmap points + derived alerts.
 * (Anomalous-intensity grid cells are what would feed broadcast triggers.)
 */
export async function getRiskOverview({ lat = 21.15, lng = 79.08, radiusKm = 400, timeSeed } = {}) {
  const latN = Number(lat);
  const lngN = Number(lng);
  const rad = Number(radiusKm) || 400;
  const halfDeg = rad / 111;

  const layers = await fetchRiskLayers({
    minLat: latN - halfDeg,
    maxLat: latN + halfDeg,
    minLng: lngN - halfDeg,
    maxLng: lngN + halfDeg,
    timeSeed,
  });

  // Rank by proximity × intensity for "highest risk near you" hints.
  const ranked = layers
    .map((e) => ({ ...e, distance_km: Number(haversineKm(latN, lngN, e.lat, e.lng).toFixed(1)) }))
    .sort((a, b) => b.intensity - a.intensity);

  return {
    layers,
    hotspots: ranked.slice(0, 5),
    generated_at: new Date().toISOString(),
    providers: ['mock-imd-rainfall', 'mock-usgs-earthquake'],
    max_radius_km: rad,
  };
}

/** Simple status helper — used to sanity check the service independently. */
export function status() {
  return { providers: ['mock-imd-rainfall', 'mock-usgs-earthquake'], active: true, mock: true };
}
