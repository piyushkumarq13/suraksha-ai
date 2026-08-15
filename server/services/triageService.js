/**
 * Victim triage "CV" service.
 *
 * Currently produces a realistic mock analysis of a photo/video upload: a handful
 * of victims with randomized severities scattered near the incident location.
 *
 * PRODUCTION / real CV: replace `generateMockVictims` with an inference call:
 *
 *   const yolo = await load('ultralytics/yolov8n');
 *   const detections = await yolo(mediaUrl);            // bounding boxes + confidence
 *   const { estimateVictims, estimateSeverity } = runPoseAnalytics(detections);
 *
 * then map each detection to a victim_triage_records row with estimated lat/lng
 * (derived from the incident location + depth heuristics) and severity.
 */

import { haversineKm } from './geoUtils.js';

const SEVERITIES = ['critical', 'critical', 'moderate', 'moderate', 'minor'];

function rand(min, max) {
  return min + Math.random() * (max - min);
}

export function analyzeMedia({ incidentLat, incidentLng, mediaUrl }) {
  return new Promise((resolve) => {
    // Artificial delay to simulate CV processing time.
    setTimeout(() => {
      const count = 2 + Math.floor(Math.random() * 4); // 2–5 victims
      const victims = Array.from({ length: count }, (_, i) => {
        const bearing = rand(0, Math.PI * 2);
        const offsetKm = rand(0.01, 0.08); // within ~80 m of the incident
        const dLat = (offsetKm * Math.cos(bearing)) / 110.574;
        const dLng = offsetKm * Math.sin(bearing) / (111.32 * Math.cos((incidentLat * Math.PI) / 180));
        const severity = SEVERITIES[i % SEVERITIES.length];
        const lat = incidentLat + dLat;
        const lng = incidentLng + dLng;
        return {
          victim_reference: `VIC-${Date.now().toString().slice(-6)}-${i + 1}`,
          severity,
          estimated_lat: Number(lat.toFixed(6)),
          estimated_lng: Number(lng.toFixed(6)),
          distance_from_incident_m: Math.round(haversineKm(incidentLat, incidentLng, lat, lng) * 1000),
          confidence: Number(rand(0.78, 0.99).toFixed(2)),
        };
      });
      resolve({ victims, mediaUrl });
    }, 1800);
  });
}