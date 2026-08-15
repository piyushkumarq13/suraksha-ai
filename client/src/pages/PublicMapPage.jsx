import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { LeafletMap } from '../components/LeafletMap.jsx';
import { Badge } from '../components/Badge.jsx';
import { getSessionId } from '../lib/session.js';

/** Public live map of active incidents with crowd-verification (no login). */
export function PublicMapPage() {
  const [posts, setPosts] = useState([]);
  const [shelters, setShelters] = useState([]);
  const [risk, setRisk] = useState([]);
  const [riskProviders, setRiskProviders] = useState([]);
  const [showHeat, setShowHeat] = useState(true);
  const [error, setError] = useState('');
  const [center, setCenter] = useState([26.8467, 80.9462]);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (p) => setCenter([p.coords.latitude, p.coords.longitude]),
        () => {}
      );
    }
  }, []);

  const load = () => {
    fetch('/api/disasters/active')
      .then((r) => r.json())
      .then(setPosts)
      .catch(() => setError('Could not load incidents'));
    fetch('/api/public/shelters')
      .then((r) => r.json())
      .then(setShelters)
      .catch(() => {});
    const [lat, lng] = center;
    fetch(`/api/public/risk?lat=${lat}&lng=${lng}&radius=300`)
      .then((r) => r.json())
      .then((d) => {
        setRisk((d.layers || []).map((p) => [p.lat, p.lng, Math.min(1, p.intensity)]));
        setRiskProviders(d.providers || []);
      })
      .catch(() => {});
  };
  useEffect(load, []);

  const confirm = async (id) => {
    const res = await fetch(`/api/disasters/${id}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: getSessionId() }),
    });
    const d = await res.json();
    setMsg(d.already ? 'You already confirmed this report.' : `Confirmed! Now ${d.count} people see this too.`);
    setPosts((prev) => prev.map((p) => (p.id === id ? { ...p, confirmation_count: d.count } : p)));
  };

  // Make confirm reachable from Leaflet popup HTML buttons.
  useEffect(() => {
    window.__surakshaConfirm = confirm;
    return () => { delete window.__surakshaConfirm; };
  });

  const markers = [
    ...posts.map((p) => ({
      id: p.id,
      lat: p.location_lat,
      lng: p.location_lng,
      severity: p.severity_level,
      popup:
        `<div style="min-width:180px">` +
        `<b style="text-transform:capitalize">${p.disaster_type}</b> — ${p.severity_level}<br/>` +
        `<span style="color:#475569;font-size:12px">${p.description || ''}</span><br/>` +
        `<span style="font-size:12px">${p.confirmation_count} confirmed</span><br/>` +
        `<button onclick="window.__surakshaConfirm(${p.id})" ` +
        `style="margin-top:6px;padding:4px 10px;border-radius:6px;border:none;background:#0b131d;color:white;font-size:12px;cursor:pointer">✅ I see this too</button>` +
        `</div>`,
    })),
    ...shelters.map((s) => ({
      id: `shelter-${s.id}`,
      lat: s.location_lat,
      lng: s.location_lng,
      color: '#0f766e',
      iconHtml: `<div style="width:16px;height:16px;border-radius:2px;transform:rotate(45deg);background:#0f766e;border:2px solid white;box-shadow:0 1px 4px rgba(0,0,0,.4)"></div>`,
      popup:
        `<div style="min-width:170px"><b>${s.name}</b><br/>` +
        `<span style="font-size:12px;color:#475569">${s.current_occupancy}/${s.capacity} occupied · ${s.available_capacity} free</span>` +
        `</div>`,
    })),
  ];

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-alert-600 text-xl text-white" aria-hidden>🗺️</span>
          <div>
            <h1 className="text-2xl font-bold text-base-900">Live Incident &amp; Risk Map</h1>
            <p className="mt-0.5 text-sm text-base-600">
              Active reports, shelters and real-time risk zones. Tap <strong>“I see this too”</strong> to confirm — no
              login.
            </p>
          </div>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-base-200 bg-white px-3 py-2 text-sm font-medium text-base-700 shadow-sm">
          <input
            type="checkbox"
            checked={showHeat}
            onChange={(e) => setShowHeat(e.target.checked)}
            className="h-4 w-4 accent-teal-600"
          />
          🌡️ Risk heatmap
        </label>
      </div>

      {msg && <p className="mt-3 rounded-lg bg-safe-100 px-3 py-2 text-sm text-safe-800">{msg}</p>}

      <div className="mt-4 overflow-hidden rounded-xl border border-base-200">
        <LeafletMap
          center={center}
          zoom={11}
          markers={markers}
          heat={showHeat ? risk : []}
          className="h-[440px] w-full"
        />
      </div>

      <div className="mt-3 flex flex-wrap gap-4 text-xs text-base-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full border-2 border-white shadow" style={{ background: '#d6332d' }} />
          Critical
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full border-2 border-white shadow" style={{ background: '#f59e0b' }} />
          Moderate
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rotate-45 rounded-[2px] bg-teal-700" /> Shelter
        </span>
        {riskProviders.length > 0 && (
          <span className="text-base-400">
            Risk data: {riskProviders.join(' · ')}
          </span>
        )}
      </div>

      <div className="mt-6 grid gap-3 md:grid-cols-2">
        {posts.map((p) => (
          <div key={p.id} className="card p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold capitalize text-base-900">{p.disaster_type}</span>
                  <Badge kind="severity" value={p.severity_level} />
                </div>
                <p className="mt-1 line-clamp-2 text-sm text-base-600">{p.description}</p>
                <p className="mt-1 break-words text-xs text-base-400">
                  📍 {p.location_lat?.toFixed(4)}, {p.location_lng?.toFixed(4)} · {new Date(p.created_at).toLocaleTimeString()}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1 sm:flex-col sm:items-end">
                <span className="rounded-full bg-base-100 px-2 py-0.5 text-xs font-semibold text-base-700">
                  {p.confirmation_count} confirmed
                </span>
                <button onClick={() => confirm(p.id)} className="btn btn-md btn-outline px-3 py-1 text-xs">
                  ✅ I see this too
                </button>
                <Link to={`/track/${p.tracking_token}`} className="text-xs font-semibold text-teal-700 hover:underline">
                  Track report →
                </Link>
              </div>
            </div>
          </div>
        ))}
        {posts.length === 0 && !error && <p className="text-sm text-base-400">No active incidents reported.</p>}
      </div>
    </div>
  );
}