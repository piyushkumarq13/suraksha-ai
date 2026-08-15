import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';

/**
 * Rescue-team verification page (public, no login).
 * Scanned from a QR code or opened from a verification link — proves a deployed
 * responder is who they claim to be before they're let into a scene.
 */
export function VerifyPage() {
  const { token } = useParams();
  const [state, setState] = useState('loading'); // loading|ok|fail
  const [v, setV] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!token) return setState('fail');
    setState('loading');
    fetch(`/api/public/verify/${encodeURIComponent(token)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('not-found'))))
      .then((data) => {
        setV(data);
        setState('ok');
      })
      .catch(() => {
        setError('This verification link is invalid or was already used.');
        setState('fail');
      });
  }, [token]);

  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-12 text-center">
      {state === 'loading' && (
        <div className="card w-full p-8 text-sm text-base-500">Verifying responder…</div>
      )}

      {state === 'fail' && (
        <div className="card w-full p-8">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-alert-100 text-3xl">✕</div>
          <h1 className="mt-4 text-xl font-bold text-alert-700">Verification failed</h1>
          <p className="mt-2 text-sm text-base-600">{error}</p>
          <Link to="/" className="btn btn-md btn-outline mt-6">Back to home</Link>
        </div>
      )}

      {state === 'ok' && v && (
        <div className="card w-full p-8">
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-safe-100 text-3xl">✅</div>
          <h1 className="mt-4 text-2xl font-bold text-base-900">Responder verified</h1>
          <p className="mt-1 text-sm text-safe-700">This team is authorised to operate at the scene.</p>

          <div className="mt-6 space-y-3 rounded-xl bg-base-50 p-4 text-left">
            <Row label="Responder" value={v.responder_name} />
            <Row label="Organisation" value={v.ngo_name} />
            <Row label="Status" value={v.dispatch_status} />
            <Row label="ETA" value={v.eta_minutes != null ? `~${v.eta_minutes} min` : '—'} />
            <Row label="Incident" value={v.incident?.disaster_type ? v.incident.disaster_type : '—'} />
            <Row label="Location" value={`${v.incident?.location_lat?.toFixed(4)}, ${v.incident?.location_lng?.toFixed(4)}`} />
            <Row label="Verified at" value={new Date(v.verified_at).toLocaleString()} />
            <Row label="Dispatch #" value={v.dispatch_id} />
          </div>

          <div className="mt-4 rounded-lg bg-safe-50 px-3 py-2 text-xs text-safe-700">
            Verified against the official dispatch registry — share only the QR with the responder; anyone scanning it sees
            proof of identity.
          </div>

          {v.incident?.tracking_url && (
            <Link to={v.incident.tracking_url} className="btn btn-md btn-outline mt-6 w-full">
              View live incident →
            </Link>
          )}
          <Link to="/map" className="btn btn-md btn-teal mt-2 w-full">Back to live map</Link>
        </div>
      )}
    </div>
  );
}

function Row({ label, value }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs font-medium uppercase tracking-wide text-base-400">{label}</span>
      <span className="text-right text-sm font-semibold capitalize text-base-800">{value}</span>
    </div>
  );
}