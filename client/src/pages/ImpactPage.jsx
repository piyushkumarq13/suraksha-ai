import { useEffect, useState } from 'react';

function StatCard({ label, value, sub, accent }) {
  return (
    <div className="card p-5">
      <p className={`text-3xl font-bold ${accent || 'text-base-900'}`}>{value}</p>
      <p className="mt-1 text-sm font-medium text-base-700">{label}</p>
      {sub && <p className="mt-0.5 text-xs text-base-400">{sub}</p>}
    </div>
  );
}

/** Public trust / impact transparency page — every number is live from the API. */
export function ImpactPage() {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/public/impact')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('load failed'))))
      .then(setD)
      .catch(() => setError('Could not load impact data'));
  }, []);

  if (error) return <div className="mx-auto max-w-3xl px-4 py-12 text-sm text-alert-700">{error}</div>;
  if (!d) return <div className="mx-auto max-w-3xl px-4 py-12 text-sm text-base-400">Loading impact data…</div>;

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-base-800 text-xl text-white" aria-hidden>📊</span>
        <div>
          <h1 className="text-2xl font-bold text-base-900">Trust &amp; Impact</h1>
          <p className="mt-0.5 text-sm text-base-600">
            Live, independently auditable numbers from the Suraksha AI platform. Nothing here is hard-coded — all figures are
            computed from public-verifiable records.
          </p>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Reports received" value={d.total_incidents} sub={`${d.active_incidents} active · ${d.resolved_incidents} resolved`} />
        <StatCard label="Verified NGOs" value={d.verified_ngos} sub={d.pending_ngos ? `${d.pending_ngos} awaiting review` : 'all onboarded'} />
        <StatCard label="Verified shelters" value={d.verified_shelters} />
        <StatCard label="Shelter slots open" value={d.shelter_slots_free} sub="/ total capacity" />
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Alerts dispatched" value={d.alerts_sent} accent="text-alert-600" />
        <StatCard label="Deployments started" value={d.dispatches} sub={`${d.dispatches_completed} completed`} accent="text-teal-600" />
        <StatCard
          label="Avg. response claim"
          value={d.avg_claim_time_min != null ? `${d.avg_claim_time_min}m` : '—'}
          sub="time from alert to NGO claim"
        />
        <StatCard label="Assistant conversations" value={d.citizen_assistant_conversations} />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="card p-5">
          <h3 className="flex items-center gap-2 font-semibold text-base-900">
            <span aria-hidden>🏠</span> Shelter occupancy
          </h3>
          <div className="mt-3 flex h-3 w-full overflow-hidden rounded-full bg-base-200">
            <div
              className="h-full rounded-full bg-teal-600"
              style={{ width: `${d.shelter_capacity ? Math.min(100, (d.shelter_occupancy / d.shelter_capacity) * 100) : 0}%` }}
            />
          </div>
          <p className="mt-2 text-sm text-base-500">
            {d.shelter_occupancy} of {d.shelter_capacity} capacity used ({d.shelter_slots_free} free).
          </p>
        </div>

        <div className="card p-5">
          <h3 className="flex items-center gap-2 font-bold text-base-900">
            <span aria-hidden>📢</span> Public broadcasts sent
          </h3>
          <p className="mt-1 text-3xl font-bold text-base-900">{d.public_broadcasts}</p>
          <p className="mt-1 text-sm text-base-500">Crisis alerts issued to citizens by district officials.</p>
        </div>
      </div>

      <p className="mt-8 text-center text-xs text-base-400">
        Data refreshed {new Date(d.generated_at).toLocaleString()}. Suraksha AI — open, accountable, real-time.
      </p>
    </div>
  );
}