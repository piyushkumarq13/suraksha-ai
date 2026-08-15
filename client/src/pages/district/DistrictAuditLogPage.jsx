import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';

export function DistrictAuditLogPage() {
  const { session } = useAuth();
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [cleanup, setCleanup] = useState(null); // {loading, result, error}

  useEffect(() => {
    if (!session) return;
    const load = async () => {
      try {
        const res = await fetch('/api/district/audit-log', {
          headers: { Authorization: `Bearer ${session.token}` },
        });
        setLogs(await res.json());
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [session]);

  const runCleanup = async () => {
    setCleanup({ loading: true });
    try {
      const res = await fetch('/api/district/calls/cleanup', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Cleanup failed');
      setCleanup({ loading: false, result: data });
      const reload = await fetch('/api/district/audit-log', {
        headers: { Authorization: `Bearer ${session.token}` },
      });
      setLogs(await reload.json());
    } catch (err) {
      setCleanup({ loading: false, error: err.message });
    }
  };

  return (
    <div className="space-y-4">
      <div className="card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-base-200 px-5 py-4">
          <div>
            <h2 className="flex items-center gap-2 font-semibold text-base-900">
              <span aria-hidden>🧾</span> Audit Log
            </h2>
            <p className="text-xs text-base-500">System actions across posts, alerts, dispatches, registrations, broadcasts and calls.</p>
          </div>
          <button onClick={runCleanup} disabled={cleanup?.loading} className="btn btn-md btn-outline w-full sm:w-auto">
            {cleanup?.loading ? 'Running…' : '🧹 Run call-data cleanup now'}
          </button>
        </div>

        {cleanup?.result && (
          <p className="border-b border-base-200 bg-safe-50 px-5 py-2.5 text-xs text-safe-800">
            Cleanup finished: deleted {cleanup.result.sessions_deleted} call session(s) older than{' '}
            {cleanup.result.retention_hours}h (cutoff {cleanup.result.cutoff}) — logged to the audit trail.
          </p>
        )}
        {cleanup?.error && (
          <p className="border-b border-base-200 bg-alert-50 px-5 py-2.5 text-xs text-alert-700">{cleanup.error}</p>
        )}

        {loading ? (
          <p className="px-5 py-6 text-sm text-base-400">Loading…</p>
        ) : logs.length === 0 ? (
          <p className="px-5 py-6 text-sm text-base-500">No audit entries.</p>
        ) : (
          <ul className="divide-y divide-base-100">
            {logs.map((l) => (
              <li key={l.id} className="px-5 py-3.5 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-base-900 px-2.5 py-1 text-xs font-semibold text-white">
                    {l.entity_type.replace(/_/g, ' ')}
                  </span>
                  <span className="rounded-full bg-base-100 px-2.5 py-1 text-xs font-semibold text-base-700">{l.action}</span>
                  <span className="text-xs text-base-500">by {l.actor_type}</span>
                  <span className="ml-auto text-xs text-base-400">{new Date(l.created_at).toLocaleString()}</span>
                </div>
                {l.notes && <p className="mt-1.5 text-xs text-base-500">{l.notes}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
