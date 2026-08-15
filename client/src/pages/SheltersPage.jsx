import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { LeafletMap } from '../components/LeafletMap.jsx';

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function SheltersPage() {
  const [shelters, setShelters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [userLoc, setUserLoc] = useState([13.0827, 80.2707]);
  const [center, setCenter] = useState([13.0827, 80.2707]);

  useEffect(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (p) => {
          const loc = [p.coords.latitude, p.coords.longitude];
          setUserLoc(loc);
          setCenter(loc);
        },
        () => {}
      );
    }
  }, []);

  useEffect(() => {
    api
      .getShelters()
      .then(setShelters)
      .catch(() => setShelters([]))
      .finally(() => setLoading(false));
  }, []);

  // Sort by distance to user when GPS is available; show nearest with distance.
  const sorted = useMemo(() => {
    return [...shelters]
      .map((s) => ({
        ...s,
        distance_km: haversineKm(userLoc[0], userLoc[1], s.location_lat, s.location_lng),
      }))
      .sort((a, b) => a.distance_km - b.distance_km);
  }, [shelters, userLoc]);

  const markers = sorted.map((s) => ({
    id: s.id,
    lat: s.location_lat,
    lng: s.location_lng,
    color: s.available_capacity > 0 ? '#0f766e' : '#b91c1c',
    popup:
      `<div style="min-width:170px"><b>${s.name}</b><br/>` +
      `<span style="font-size:12px;color:#475569">${s.available_capacity} free of ${s.capacity}</span><br/>` +
      `<span style="font-size:12px;color:#475569">~${s.distance_km.toFixed(1)} km away</span></div>`,
  }));

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-teal-600 text-xl text-white" aria-hidden>🏠</span>
        <div>
          <h1 className="text-2xl font-bold text-base-900">Find a Shelter</h1>
          <p className="mt-0.5 text-sm text-base-600">
            Verified open shelters near you, sorted by distance, with live occupancy. No login needed.
          </p>
        </div>
      </div>

      <div className="mt-5 overflow-hidden rounded-xl border border-base-200">
        <LeafletMap center={center} zoom={11} markers={markers} className="h-[360px] w-full" />
      </div>

      {loading && <p className="mt-6 text-sm text-base-400">Loading shelters…</p>}

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {sorted.map((s) => {
          const pct = s.capacity > 0 ? Math.round((s.current_occupancy / s.capacity) * 100) : 0;
          const full = pct >= 85;
          return (
            <div key={s.id} className="card p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-base-900">{s.name}</h3>
                  <p className="mt-0.5 text-xs text-base-500">📍 ~{s.distance_km.toFixed(1)} km from you</p>
                </div>
                {full ? (
                  <span className="rounded-full bg-alert-100 px-2.5 py-0.5 text-xs font-semibold text-alert-800">
                    Near full
                  </span>
                ) : (
                  <span className="rounded-full bg-safe-100 px-2.5 py-0.5 text-xs font-semibold text-safe-700">
                    Open
                  </span>
                )}
              </div>
              <div className="mt-3">
                <div className="flex justify-between text-xs text-base-500">
                  <span>Occupancy</span>
                  <span>{s.current_occupancy} / {s.capacity}</span>
                </div>
                <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-base-100">
                  <div className={`h-full rounded-full ${pct >= 85 ? 'bg-alert-500' : 'bg-teal-500'}`} style={{ width: `${Math.min(100, pct)}%` }} />
                </div>
              </div>
              <p className="mt-3 text-sm text-base-600">
                Available capacity: <span className="font-semibold text-base-800">{s.available_capacity}</span>
              </p>
              <p className="mt-1 text-sm text-base-500">Contact: {s.contact_phone || '—'}</p>
            </div>
          );
        })}
      </div>

      {!loading && shelters.length === 0 && (
        <div className="card mt-6 p-8 text-center">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-base-100 text-2xl" aria-hidden>🏠</div>
          <p className="mt-3 text-sm font-medium text-base-700">No shelters available right now</p>
          <p className="mt-1 text-xs text-base-500">Check back soon — officials update occupancy in real time.</p>
        </div>
      )}
    </div>
  );
}