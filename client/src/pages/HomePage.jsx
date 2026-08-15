import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';

export function HomePage() {
  const [stats, setStats] = useState(null);

  useEffect(() => {
    api.getStats().then(setStats).catch(() => setStats(null));
  }, []);

  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden bg-base-950 text-white">
        <div className="pointer-events-none absolute inset-0 opacity-30 [background-image:radial-gradient(circle_at_20%_20%,#0f766e_0,transparent_40%),radial-gradient(circle_at_80%_10%,#d6332d_0,transparent_45%)]" />
        <div className="relative mx-auto max-w-6xl px-4 py-16 md:py-24">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-base-700 bg-base-900 px-3 py-1 text-xs font-medium text-teal-300">
            <span className="h-2 w-2 animate-pulse rounded-full bg-teal-400" /> Live across your district
          </p>
          <h1 className="max-w-3xl text-4xl font-extrabold leading-tight tracking-tight md:text-5xl">
            Real-time AI that coordinates evacuation, triages victims, and routes emergency services during natural
            disasters.
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-base-300">
            Suraksha AI connects citizens, rescue teams and district officials on one hyperlocal network — so the right
            help reaches the right place, faster.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <Link to="/report" className="btn btn-alert btn-lg w-full sm:w-auto">
              🚨 Report an Emergency
            </Link>
            <Link to="/call" className="btn btn-lg bg-teal-400 text-base-900 hover:bg-teal-300 w-full sm:w-auto">
              🎙️ AI Voice Call
            </Link>
            <Link to="/track" className="btn btn-lg bg-white/10 text-white ring-1 ring-white/25 hover:bg-white/20 w-full sm:w-auto">
              📍 Track My Report
            </Link>
            <Link to="/ngos" className="btn btn-lg bg-white/10 text-white ring-1 ring-white/25 hover:bg-white/20 w-full sm:w-auto">
              🚨 Nearby Rescue
            </Link>
          </div>

          <p className="mt-4 text-sm text-base-400">
            No account needed. No login. Just tap and report — help comes to you.
          </p>
        </div>
      </section>

      {/* Public trust / impact strip — real seeded numbers, no login */}
      <section className="border-y border-base-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-10">
          <div className="flex items-center gap-2">
            <span className="text-xl" aria-hidden>📊</span>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-base-500">
              Suraksha AI, by the numbers
            </h2>
          </div>
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4">
            <StatCard
              icon="🛟"
              label="Incidents responded to"
              value={stats?.total_incidents_responded}
              fallback="—"
              hint="live incidents logged"
            />
            <StatCard icon="🤝" label="Verified NGOs on the network" value={stats?.verified_ngos} fallback="—" hint="checked & trained" />
            <StatCard
              icon="⏱️"
              label="Average claim time"
              value={stats?.avg_claim_time_min != null ? `${stats.avg_claim_time_min}m` : '—'}
              fallback="—"
              hint="to first responder"
            />
            <StatCard icon="🚨" label="Active incidents now" value={stats?.active_incidents} fallback="—" hint="being handled" />
          </div>
        </div>
      </section>

      {/* How it works / entry points */}
      <section className="mx-auto max-w-6xl px-4 py-14">
        <h2 className="text-2xl font-bold text-base-900">How it works</h2>
        <p className="mt-1 text-sm text-base-600">Three quick ways to get help — all anonymous, all instant.</p>
        <div className="mt-6 grid gap-6 md:grid-cols-3">
          <EntryCard
            to="/report"
            icon="🚨"
            title="Report an Emergency"
            body="Tap once to report a flood, fire, quake or cyclone with your location. Works anonymously, works instantly."
            cta="Report now"
            accent="alert"
          />
          <EntryCard
            to="/track"
            icon="📍"
            title="Track My Report"
            body="Every report gets a shareable tracking link. Follow its live status even if you reported without an account."
            cta="Track now"
            accent="amber"
          />
          <EntryCard
            to="/shelters"
            icon="🏠"
            title="Find a Shelter"
            body="See verified open shelters near you with live occupancy — updated by district officials and rescue teams."
            cta="Find shelter"
            accent="teal"
          />
        </div>
      </section>

      {/* Responders */}
      <section className="border-t border-base-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-12">
          <div className="flex items-center gap-2">
            <span className="text-xl" aria-hidden>🛟</span>
            <h2 className="text-2xl font-bold text-base-900">Built for responders too</h2>
          </div>
          <div className="mt-6 grid gap-6 md:grid-cols-2">
            <div className="card p-6">
              <h3 className="flex items-center gap-2 text-lg font-semibold text-base-900">
                <span aria-hidden>🤝</span> NGO & Rescue Teams
              </h3>
              <p className="mt-2 text-sm text-base-600">
                Claim nearby alerts, dispatch teams, and keep live team status — all in one console.
              </p>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <Link to="/ngo/login" className="btn btn-md btn-primary flex-1">
                  NGO Login
                </Link>
                <Link to="/ngo/register" className="btn btn-md btn-outline flex-1">
                  Register your team
                </Link>
              </div>
            </div>
            <div className="card p-6">
              <h3 className="flex items-center gap-2 text-lg font-semibold text-base-900">
                <span aria-hidden>🏛️</span> District Officials
              </h3>
              <p className="mt-2 text-sm text-base-600">
                Oversee incidents, verify NGOs, and push broadcasts from a single operational view.
              </p>
              <div className="mt-4">
                <Link to="/district/login" className="btn btn-md btn-primary w-full sm:w-auto">
                  District Login
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function StatCard({ icon, label, value, fallback, hint }) {
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between">
        <div className="grid h-9 w-9 place-items-center rounded-lg bg-base-100 text-lg" aria-hidden>{icon}</div>
        <div className="text-2xl font-extrabold tracking-tight text-base-900">{value ?? fallback}</div>
      </div>
      <div className="mt-2 text-sm font-medium text-base-700">{label}</div>
      <div className="text-xs text-base-400">{hint}</div>
    </div>
  );
}

const ACCENT = {
  alert: 'border-t-4 border-alert-600',
  amber: 'border-t-4 border-amber-400',
  teal: 'border-t-4 border-teal-500',
};

function EntryCard({ to, icon, title, body, cta, accent }) {
  return (
    <Link to={to} className={`card block p-6 transition-shadow hover:shadow-md ${ACCENT[accent]}`}>
      <div className="grid h-11 w-11 place-items-center rounded-xl bg-base-100 text-xl" aria-hidden>{icon}</div>
      <h3 className="mt-3 text-lg font-semibold text-base-900">{title}</h3>
      <p className="mt-2 text-sm text-base-600">{body}</p>
      <span className="mt-4 inline-block text-sm font-semibold text-alert-600">{cta} →</span>
    </Link>
  );
}