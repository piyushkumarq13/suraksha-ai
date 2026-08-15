import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';

const TYPE_LABELS = {
  ngo: 'NGO',
  govt_rescue: 'Govt Rescue',
  hospital: 'Hospital',
  fire_service: 'Fire Service',
};

const TABS = [
  { key: 'all', label: 'All' },
  { key: 'verified', label: 'Verified' },
  { key: 'pending', label: 'Pending' },
];

export function DistrictNgosPage() {
  const { session } = useAuth();
  const [ngos, setNgos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('all');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [flash, setFlash] = useState('');

  const load = async () => {
    try {
      const res = await fetch('/api/district/ngos', {
        headers: { Authorization: `Bearer ${session.token}` },
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to load');
      setNgos(d);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!session) return;
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  const act = async (id, action) => {
    setBusyId(id);
    setError('');
    try {
      const res = await fetch(`/api/district/ngos/${id}/${action === 'revoke' ? 'verify' : action}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.token}`, 'Content-Type': 'application/json' },
        body: action === 'revoke' ? JSON.stringify({ verified: false }) : undefined,
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Action failed');
      await load();
      const msg =
        action === 'approve' ? `NGO #${id} approved` : action === 'revoke' ? `NGO #${id} approval revoked` : `NGO #${id} rejected`;
      setFlash(msg);
      setTimeout(() => setFlash(''), 2500);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusyId(null);
    }
  };

  const counts = useMemo(
    () => ({
      verified: ngos.filter((n) => n.verified === 1).length,
      pending: ngos.filter((n) => n.verified === 0).length,
    }),
    [ngos]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ngos.filter((n) => {
      const inTab = tab === 'all' || (tab === 'verified' ? n.verified === 1 : n.verified === 0);
      if (!inTab) return false;
      if (!q) return true;
      return (
        (n.name || '').toLowerCase().includes(q) ||
        (TYPE_LABELS[n.type] || n.type || '').toLowerCase().includes(q) ||
        (n.type || '').toLowerCase().includes(q)
      );
    });
  }, [ngos, tab, query]);

  if (error && !loading) return <p className="text-sm text-alert-700">{error}</p>;

  return (
    <div className="space-y-4">
      <div className="card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-base-200 px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 font-semibold text-base-900">
              <span aria-hidden>🤝</span> Manage NGOs
            </h2>
            <p className="text-xs text-base-500">
              All rescue organisations around the district. Only verified NGOs receive live alerts.
            </p>
          </div>
          {!loading && (
            <span className="inline-flex items-center gap-2 rounded-full bg-base-100 px-3 py-1 text-xs font-semibold text-base-700">
              <span className="text-safe-700">{counts.verified} verified</span>
              <span className="text-base-300">·</span>
              <span className="text-amber-700">{counts.pending} pending</span>
            </span>
          )}
        </div>

        <div className="flex flex-col gap-3 border-b border-base-200 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {TABS.map((t) => (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  tab === t.key ? 'bg-base-900 text-white' : 'bg-base-100 text-base-600 hover:bg-base-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <input
            className="input sm:w-64"
            placeholder="Search name or type…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        {flash && <p className="border-b border-base-200 bg-safe-50 px-5 py-2 text-xs font-medium text-safe-700">{flash}</p>}
        {error && <p className="border-b border-base-200 bg-alert-50 px-5 py-2 text-xs font-medium text-alert-700">{error}</p>}

        {loading ? (
          <p className="px-5 py-6 text-sm text-base-400">Loading NGOs…</p>
        ) : filtered.length === 0 ? (
          <p className="px-5 py-6 text-sm text-base-500">No NGOs match this view.</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 p-4 md:grid-cols-2 md:p-5 xl:grid-cols-3">
            {filtered.map((n) => (
              <div key={n.id} className="card flex flex-col p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate font-semibold text-base-900">{n.name}</h3>
                    <p className="mt-0.5 text-xs font-medium capitalize text-base-500">{TYPE_LABELS[n.type] || n.type}</p>
                  </div>
                  {n.verified === 1 ? (
                    <span className="shrink-0 rounded-full bg-safe-100 px-2.5 py-1 text-xs font-semibold text-safe-700">Verified</span>
                  ) : (
                    <span className="shrink-0 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">Pending</span>
                  )}
                </div>

                <div className="mt-3 space-y-1 text-xs text-base-500">
                  <p>
                    <span aria-hidden>📍</span> {n.service_radius_km} km service radius
                  </p>
                  {n.contact_phone && (
                    <p>
                      <span aria-hidden>📞</span> {n.contact_phone}
                    </p>
                  )}
                </div>

                {(n.specializations || []).length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {(n.specializations || []).map((s) => (
                      <span key={s} className="rounded-full bg-base-100 px-2 py-0.5 text-[11px] font-medium text-base-600">
                        {s}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap gap-2 pt-1">
                  {n.verified === 0 ? (
                    <>
                      <button onClick={() => act(n.id, 'approve')} disabled={busyId === n.id} className="btn btn-sm btn-teal w-full sm:w-auto">
                        Approve
                      </button>
                      <button onClick={() => act(n.id, 'reject')} disabled={busyId === n.id} className="btn btn-sm btn-outline w-full text-alert-700 sm:w-auto">
                        Reject
                      </button>
                    </>
                  ) : (
                    <button onClick={() => act(n.id, 'revoke')} disabled={busyId === n.id} className="btn btn-sm btn-ghost w-full border border-base-200 sm:w-auto">
                      Revoke approval
                    </button>
                  )}
                  <Link to="/district/incidents" className="btn btn-sm btn-outline w-full sm:w-auto">
                    Track
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
