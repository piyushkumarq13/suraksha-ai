import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { Badge, DisasterType } from '../../components/Badge.jsx';

/** All incidents + manual dispatch override (assign a specific NGO to an alert). */
export function DistrictIncidentsPage() {
  const { session } = useAuth();
  const [incidents, setIncidents] = useState([]);
  const [ngos, setNgos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pickFor, setPickFor] = useState(null); // { alertId, postId }
  const [pickNgo, setPickNgo] = useState('');
  const [flash, setFlash] = useState('');

  const load = async () => {
    try {
      const [inc, n] = await Promise.all([
        fetch('/api/district/incidents', { headers: { Authorization: `Bearer ${session.token}` } }).then((r) => r.json()),
        fetch('/api/district/ngos', { headers: { Authorization: `Bearer ${session.token}` } }).then((r) => r.json()),
      ]);
      setIncidents(inc);
      setNgos((n || []).filter((x) => x.verified === 1));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!session) return;
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  const assign = async (alertId) => {
    if (!pickNgo) return;
    try {
      const res = await fetch(`/api/district/alerts/${alertId}/dispatch`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ngo_id: Number(pickNgo) }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Assignment failed');
      setPickFor(null);
      setPickNgo('');
      setFlash(`Alert #${alertId} assigned to ${d.ngo_name}.`);
      setTimeout(() => setFlash(''), 3000);
    } catch (err) {
      setFlash(err.message);
    }
  };

  return (
    <div className="card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-base-200 px-5 py-4">
        <div>
          <h2 className="flex items-center gap-2 font-semibold text-base-900">
            <span aria-hidden>🌐</span> Incidents
          </h2>
          <p className="text-xs text-base-500">
            All reported disasters. Assign an alert manually to a specific verified NGO if needed.
          </p>
        </div>
        {flash && <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-700">{flash}</span>}
      </div>
      {loading ? (
        <p className="px-5 py-6 text-sm text-base-400">Loading…</p>
      ) : incidents.length === 0 ? (
        <p className="px-5 py-6 text-sm text-base-500">No incidents.</p>
      ) : (
        <ul className="divide-y divide-base-100">
          {incidents.map((i) => {
            const alert = i.alerts?.[0] || (pickFor?.postId === i.id ? null : null);
            return (
              <li key={i.id} className="px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <DisasterType type={i.disaster_type} />
                      <Badge kind="severity" value={i.severity_level} />
                      <Badge kind="status" value={i.status} />
                      {i.is_quick_sos === 1 && (
                        <span className="rounded-full bg-alert-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">SOS</span>
                      )}
                    </div>
                    <p className="mt-1.5 line-clamp-1 text-sm text-base-500">{i.description}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-base-400">
                      <span aria-hidden>📍</span>
                      {i.location_lat?.toFixed(4)}, {i.location_lng?.toFixed(4)} · {i.confirmation_count} confirmed ·{' '}
                      {new Date(i.created_at).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {i.tracking_token && (
                      <a href={`/track/${i.tracking_token}`} target="_blank" rel="noreferrer" className="btn btn-sm btn-outline">
                        Track
                      </a>
                    )}
                    {i.sent_alert_id && i.sent_alert_status !== 'claimed' && (
                      <button
                        onClick={() => setPickFor(pickFor?.alertId === i.sent_alert_id ? null : { alertId: i.sent_alert_id, postId: i.id })}
                        className={`btn btn-sm ${pickFor?.alertId === i.sent_alert_id ? 'btn-ghost' : 'btn-outline text-alert-700'}`}
                      >
                        {pickFor?.alertId === i.sent_alert_id ? 'Cancel' : 'Manual assign'}
                      </button>
                    )}
                  </div>
                </div>

                {pickFor?.alertId === i.sent_alert_id && (
                  <div className="mt-3 flex flex-col gap-2 rounded-xl bg-base-50 p-3 sm:flex-row sm:items-center">
                    <select className="input flex-1" value={pickNgo} onChange={(e) => setPickNgo(e.target.value)}>
                      <option value="">Select a verified NGO…</option>
                      {ngos.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.name} · {n.service_radius_km} km
                        </option>
                      ))}
                    </select>
                    <button onClick={() => assign(i.sent_alert_id)} disabled={!pickNgo} className="btn btn-md btn-teal w-full sm:w-auto">
                      Assign team
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}