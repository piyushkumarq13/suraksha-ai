import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getSessionId } from '../lib/session.js';

function haversineKm(a, b) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * "Contact Nearby NGOs" — a public directory of verified rescue teams with
 * tap-to-call tel: links and a per-NGO direct alert (raises a targeted report
 * to exactly that organisation). Fully anonymous.
 */
export function NgosDirectoryPage() {
  const [ngos, setNgos] = useState([]);
  const [location, setLocation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statuses, setStatuses] = useState({}); // ngoId -> {loading, tracking_token}

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/public/ngos');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not load rescue teams');
        setNgos(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
      if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
          () => setLocation(null),
          { enableHighAccuracy: true, timeout: 8000 }
        );
      }
    })();
  }, []);

  const ranked = useMemo(() => {
    const withDist = ngos.map((n) => ({
      ...n,
      distance_km: location && n.headquarters_lat ? haversineKm(location, { lat: n.headquarters_lat, lng: n.headquarters_lng }) : null,
    }));
    return [...withDist].sort((a, b) => {
      if (a.distance_km === null && b.distance_km === null) return a.name.localeCompare(b.name);
      if (a.distance_km === null) return 1;
      if (b.distance_km === null) return -1;
      return a.distance_km - b.distance_km;
    });
  }, [ngos, location]);

  const directAlert = async (ngo) => {
    if (statuses[ngo.id]?.loading) return;
    setStatuses((s) => ({ ...s, [ngo.id]: { loading: true } }));
    try {
      const res = await fetch('/api/public/direct-alert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ngoId: ngo.id,
          disaster_type: 'other',
          severity_level: 'severe',
          lat: location?.lat ?? 13.0827,
          lng: location?.lng ?? 80.2707,
          description: 'Direct alert raised from the Nearby NGOs directory',
          language: 'en',
          session_id: getSessionId(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not send the alert');
      setStatuses((s) => ({ ...s, [ngo.id]: { loading: false, tracking_token: data.tracking_token } }));
    } catch (err) {
      setStatuses((s) => ({ ...s, [ngo.id]: { loading: false, error: err.message } }));
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <div className="text-center">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-alert-600 text-2xl text-white" aria-hidden>🚨</div>
        <h1 className="mt-3 text-2xl font-bold text-base-900">Contact Nearby Rescue Teams</h1>
        <p className="mt-1 text-sm text-base-600">
          {ngos.length} verified {ngos.length === 1 ? 'team' : 'teams'} ready to respond. Call directly, or send a targeted
          alert to one team.
        </p>
      </div>

      {location && (
        <p className="mt-3 text-center text-xs text-base-500">
          Sorted by distance from your location{ngos.length ? ' (nearest first)'.toLowerCase() : ''}.
        </p>
      )}

      {loading && <p className="mt-8 text-center text-sm text-base-400">Loading rescue teams…</p>}
      {error && <p className="mt-8 text-center text-sm text-alert-700">{error}</p>}

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {ranked.map((ngo) => {
          const st = statuses[ngo.id];
          return (
            <div key={ngo.id} className="card p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold text-base-900">{ngo.name}</h3>
                  <p className="text-xs capitalize text-base-500">
                    {String(ngo.type || 'ngo').replace('_', ' ')}
                    {ngo.distance_km !== null && ` · ${ngo.distance_km.toFixed(1)} km away`}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-safe-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-safe-700">
                  ✅ verified
                </span>
              </div>

              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                {ngo.contact_phone && (
                  <a href={`tel:${ngo.contact_phone.replace(/\s|-/g, '')}`} className="btn btn-md btn-outline w-full flex-1 sm:w-auto">
                    📞 Call
                  </a>
                )}
                <button
                  onClick={() => directAlert(ngo)}
                  disabled={st?.loading}
                  className="btn btn-md btn-alert w-full flex-1 sm:w-auto"
                >
                  {st?.loading ? 'Sending…' : '🚨 Direct alert'}
                </button>
              </div>

              {st?.tracking_token && (
                <div className="mt-3 rounded-lg bg-safe-50 px-3 py-2 text-sm text-safe-800 ring-1 ring-safe-200">
                  Alert sent to {ngo.name}. Track it:&nbsp;
                  <Link to={`/track/${st.tracking_token}`} className="font-semibold underline">see live progress →</Link>
                </div>
              )}
              {st?.error && (
                <p className="mt-3 text-sm text-alert-700">{st.error}</p>
              )}
            </div>
          );
        })}
      </div>

      <p className="mt-8 text-center text-xs text-base-400">
        Prefer to just raise an SOS? Open the <Link to="/report" className="font-semibold text-primary-600 underline">Quick SOS</Link> or the{' '}
        <Link to="/call" className="font-semibold text-primary-600 underline">AI voice call</Link>.
      </p>
    </div>
  );
}