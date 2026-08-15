import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { Badge } from '../../components/Badge.jsx';

async function authed(path, token) {
  const res = await fetch(path, { headers: { Authorization: `Bearer ${token}` } });
  const d = await res.json();
  if (!res.ok) throw new Error(d.error || 'Failed to load');
  return d;
}

const TYPE_ICONS = { flood: '🌊', earthquake: '🏚️', landslide: '⛰️', cyclone: '🌀', fire: '🔥', other: '⚠️' };

/** District command overview: KPIs + NGO approval queue with audit trail. */
export function DistrictOverviewPage() {
  const { session } = useAuth();
  const [data, setData] = useState(null);
  const [queue, setQueue] = useState([]);
  const [error, setError] = useState('');
  const [act, setAct] = useState('');

  const loadAll = async () => {
    try {
      const [ov, q] = await Promise.all([
        authed('/api/district/overview', session.token),
        authed('/api/district/ngos', session.token),
      ]);
      setData(ov);
      setQueue(q.filter((n) => n.verified === 0));
    } catch (e) {
      setError(e.message);
    }
  };

  useEffect(() => {
    if (!session) return;
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  const actOnNgo = async (id, action) => {
    setAct(action === 'verify' ? 'Verifying…' : 'Rejecting…');
    try {
      const res = await fetch(`/api/district/ngos/${id}/${action === 'verify' ? 'verify' : 'reject'}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.token}` },
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Action failed');
      setQueue((prev) => prev.filter((n) => n.id !== id));
      setAct(action === 'verify' ? `NGO #${id} verified` : `NGO #${id} rejected`);
      setTimeout(() => setAct(''), 2500);
    } catch (e) {
      setError(e.message);
      setAct('');
    }
  };

  if (error) return <p className="text-sm text-alert-700">{error}</p>;
  if (!data) return <p className="text-sm text-base-400">Loading overview…</p>;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
        <Stat label="Total reports" value={data.total_posts} icon="🧾" />
        <Stat label="Active incidents" value={data.active_posts} tone="alert" icon="🚨" />
        <Stat label="Critical / severe" value={data.critical_posts} tone="alert" sub="requires urgent attention" icon="🆘" />
        <Stat label="Verified NGOs" value={data.verified_ngos} tone="teal" icon="🤝" />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:gap-4">
        <Stat label="Teams deployed" value={data.teams_deployed} tone="teal" sub="en route or on scene" icon="🚑" />
        <Stat label="Active dispatches" value={data.dispatches_active} icon="📡" />
        <Stat
          label="Calls needing a human"
          value={(data.escalated_calls || []).length}
          tone="amber"
          sub="in-call escalation flagged for a responder"
          icon="📞"
        />
      </div>

      {(data.escalated_calls || []).length > 0 && (
        <section className="card">
          <div className="flex items-center justify-between gap-3 border-b border-base-200 px-5 py-4">
            <div>
              <h2 className="flex items-center gap-2 font-semibold text-base-900">
                <span aria-hidden>🆘</span> Calls awaiting a human responder
              </h2>
              <p className="text-xs text-base-500">
                Callers who asked to speak to a real person (or clearly needed one). These are priority follow-ups.
              </p>
            </div>
          </div>
          <ul className="divide-y divide-base-100">
            {data.escalated_calls.map((c) => (
              <li key={c.call_session_id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium capitalize text-base-900">{c.suggested_type || 'Not specified'}</p>
                    <span className="rounded-full bg-base-100 px-2 py-0.5 text-xs font-semibold uppercase text-base-600">
                      {c.language}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-base-500">
                    Called {new Date(c.created_at).toLocaleString()} · flagged {new Date(c.updated_at).toLocaleString()}
                  </p>
                </div>
                {c.tracking_token && (
                  <a
                    href={`/track/${c.tracking_token}`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-sm btn-teal"
                  >
                    View report
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card p-5 sm:p-6">
        <h2 className="flex items-center gap-2 font-semibold text-base-900">
          <span aria-hidden>📊</span> Active incidents by type
        </h2>
        {data.active_by_type?.length ? (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {data.active_by_type.map((r) => (
              <div
                key={`${r.disaster_type}-${r.severity_level}`}
                className="rounded-xl border border-base-200 bg-base-50 p-4 transition-colors hover:bg-base-100"
              >
                <div className="flex items-center justify-between">
                  <span className="text-2xl" aria-hidden>{TYPE_ICONS[r.disaster_type] || TYPE_ICONS.other}</span>
                  <Badge kind="severity" value={r.severity_level} />
                </div>
                <div className="mt-2 font-semibold capitalize text-base-900">{r.disaster_type}</div>
                <div className="text-xs text-base-500">{r.n} report{r.n > 1 ? 's' : ''}</div>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-4 text-sm text-base-500">No active incidents.</p>
        )}
      </section>

      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-base-200 px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 font-semibold text-base-900">
              <span aria-hidden>🤝</span> NGO approval queue
            </h2>
            <p className="text-xs text-base-500">
              New rescue organisations awaiting verification. Only verified NGOs receive live alerts.
            </p>
          </div>
          {act && <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-700">{act}</span>}
        </div>
        {queue.length === 0 ? (
          <p className="px-5 py-6 text-sm text-base-500">No pending registrations — all caught up. ✅</p>
        ) : (
          <ul className="divide-y divide-base-100">
            {queue.map((n) => (
              <li key={n.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                <div className="min-w-0">
                  <p className="font-medium text-base-900">{n.name}</p>
                  <p className="mt-0.5 text-xs text-base-500">
                    {n.type} · {n.contact_phone || 'no phone'} · {n.service_radius_km} km service radius
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Link to={`/district/incidents`} className="btn btn-sm btn-outline">
                    Track
                  </Link>
                  <button onClick={() => actOnNgo(n.id, 'reject')} className="btn btn-sm btn-outline text-alert-700">
                    Reject
                  </button>
                  <button onClick={() => actOnNgo(n.id, 'verify')} className="btn btn-sm btn-teal">
                    Verify
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value, tone = 'base', sub, icon }) {
  const tones = { base: 'text-base-900', alert: 'text-alert-600', teal: 'text-safe-700', amber: 'text-amber-600' };
  const iconBg = { base: 'bg-base-100', alert: 'bg-alert-100', teal: 'bg-safe-100', amber: 'bg-amber-100' };
  return (
    <div className="card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className={`text-2xl font-extrabold sm:text-3xl ${tones[tone]}`}>{value}</div>
          <div className="mt-1 text-sm text-base-600">{label}</div>
          {sub && <div className="mt-0.5 text-xs text-base-400">{sub}</div>}
        </div>
        {icon && (
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-lg ${iconBg[tone]}`} aria-hidden>
            {icon}
          </span>
        )}
      </div>
    </div>
  );
}