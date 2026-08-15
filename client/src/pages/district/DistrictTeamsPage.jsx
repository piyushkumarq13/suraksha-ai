import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { Badge } from '../../components/Badge.jsx';

export function DistrictTeamsPage() {
  const { session } = useAuth();
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!session) return;
    const load = async () => {
      try {
        const res = await fetch('/api/district/teams', {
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
        <h2 className="flex items-center gap-2 font-semibold text-base-900">
          <span aria-hidden>🚑</span> Teams on the ground
        </h2>
        <p className="text-xs text-base-500">Live team status across all verified NGOs.</p>
      </div>
      {loading ? (
        <p className="px-5 py-6 text-sm text-base-400">Loading…</p>
      ) : teams.length === 0 ? (
        <p className="px-5 py-6 text-sm text-base-500">No teams reporting live status.</p>
      ) : (
        <ul className="divide-y divide-base-100">
          {teams.map((t) => {
            const loadPct = t.max_capacity > 0 ? Math.round((t.current_load / t.max_capacity) * 100) : 0;
            return (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div className="min-w-0">
                  <p className="font-medium text-base-900">{t.ngo_name}</p>
                  <div className="mt-1">
                    <Badge kind="status" value={t.status} />
                  </div>
                </div>
                <div className="w-full sm:w-auto sm:text-right">
                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                    <span className="text-xs font-medium text-base-500">Load {t.current_load}/{t.max_capacity}</span>
                    <span className={`text-xs font-semibold ${loadPct >= 100 ? 'text-alert-700' : 'text-base-500'}`}>{loadPct}%</span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-base-100 sm:w-32">
                    <div
                      className={`h-full rounded-full ${loadPct >= 100 ? 'bg-alert-500' : 'bg-teal-500'}`}
                      style={{ width: `${Math.min(100, loadPct)}%` }}
                    />
                  </div>
                  <p className="mt-1.5 text-xs text-base-400">
                    📍 {t.current_lat?.toFixed(4)}, {t.current_lng?.toFixed(4)}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}