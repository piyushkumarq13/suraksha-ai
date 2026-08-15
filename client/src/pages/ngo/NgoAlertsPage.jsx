import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { Badge, DisasterType } from '../../components/Badge.jsx';

async function authed(path, token, options = {}) {
  const res = await fetch(path, {
    method: options.method || 'GET',
    headers: { ...(options.headers || {}), Authorization: `Bearer ${token}` },
    body: options.body,
  });
  const d = await res.json();
  if (!res.ok) throw new Error(d.error || 'Request failed');
  return d;
}

export function NgoAlertsPage() {
  const { session } = useAuth();
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [claimingId, setClaimingId] = useState(null);
  const [error, setError] = useState('');
  const [flash, setFlash] = useState('');

  useEffect(() => {
    if (!session) return;
    authed('/api/ngo/dashboard', session.token)
      .then((d) => setAlerts(d.alerts || []))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [session]);

  const claim = async (alertId) => {
    setClaimingId(alertId);
    setError('');
    setFlash('');
    try {
      const d = await authed(`/api/ngo/alerts/${alertId}/claim`, session.token, { method: 'POST' });
      setAlerts((prev) => prev.map((a) => (a.id === alertId ? { ...a, status: 'claimed' } : a)));
      setFlash(`Assigned to ${d.responder_name} · ETA ${d.eta_minutes} min`);
    } catch (e) {
      setError(e.message);
    } finally {
      setClaimingId(null);
    }
  };

  return (
    <div className="card">
      <div className="border-b border-base-200 px-5 py-4">
        <h2 className="font-semibold text-base-900">Alerts</h2>
        <p className="text-xs text-base-500">Incoming incident alerts. Claim one to assign a responder and route the team.</p>
      </div>
      {error && <p className="border-b border-base-100 px-5 py-3 text-sm text-alert-700">{error}</p>}
      {flash && <p className="border-b border-base-100 bg-teal-50 px-5 py-3 text-sm text-teal-800">🚒 {flash}</p>}
      {loading ? (
        <p className="px-5 py-6 text-sm text-base-400">Loading…</p>
      ) : alerts.length === 0 ? (
        <p className="px-5 py-6 text-sm text-base-500">No alerts.</p>
      ) : (
        <ul className="divide-y divide-base-100">
          {alerts.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <DisasterType type={a.disaster_type} />
                  <Badge kind="severity" value={a.severity_level} />
                </div>
                <p className="mt-1.5 line-clamp-2 text-sm text-base-600">{a.description}</p>
                <p className="mt-1 text-xs text-base-400">
                  {a.distance_km != null ? `${a.distance_km} km away` : ''}
                  {a.confirmation_count != null ? ` · 🫂 ${a.confirmation_count} confirmations` : ''}
                </p>
              </div>
              <div className="ml-auto flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
                <Badge kind="status" value={a.status} />
                {a.status !== 'claimed' && a.status !== 'dismissed' && (
                  <button
                    onClick={() => claim(a.id)}
                    disabled={claimingId === a.id}
                    className="btn btn-md btn-alert w-full sm:w-auto"
                  >
                    {claimingId === a.id ? 'Routing…' : 'Respond / Assign to team'}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
