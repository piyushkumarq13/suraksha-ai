import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { Badge } from '../../components/Badge.jsx';

export function NgoTeamStatusPage() {
  const { session } = useAuth();
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!session) return;
    const load = async () => {
      try {
        const res = await fetch('/api/ngo/team-status', {
          headers: { Authorization: `Bearer ${session.token}` },
        });
        setTeams(await res.json());
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [session]);

  return (
    <div className="card">
      <div className="border-b border-base-200 px-5 py-4">
        <h2 className="font-semibold text-base-900">Team Live Status</h2>
        <p className="text-xs text-base-500">Live location/capacity sync arrives in Prompt 2.</p>
      </div>
      {loading ? (
        <p className="px-5 py-6 text-sm text-base-400">Loading…</p>
      ) : teams.length === 0 ? (
        <p className="px-5 py-6 text-sm text-base-500">No live team records.</p>
      ) : (
        <ul className="divide-y divide-base-100">
          {teams.map((t) => {
            const pct = t.max_capacity ? Math.min(100, Math.round((t.current_load / t.max_capacity) * 100)) : 0;
            return (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-base-100 text-base-700" aria-hidden>📍</span>
                    <span className="font-medium text-base-900">Team #{t.id}</span>
                    <Badge kind="status" value={t.status} />
                  </div>
                  <div className="mt-2 flex items-center gap-2 text-sm text-base-600">
                    <span>Load {t.current_load}/{t.max_capacity}</span>
                    <div className="h-1.5 w-32 max-w-full overflow-hidden rounded-full bg-base-100">
                      <div className={`h-full rounded-full ${pct >= 90 ? 'bg-alert-500' : pct >= 60 ? 'bg-amber-400' : 'bg-safe-500'}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                </div>
                <div className="text-right text-xs text-base-500">
                  <div>{t.current_lat?.toFixed(4)}, {t.current_lng?.toFixed(4)}</div>
                  <div>Updated {t.updated_at ? new Date(t.updated_at).toLocaleTimeString() : '—'}</div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}