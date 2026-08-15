import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { Badge } from '../../components/Badge.jsx';
import { LeafletMap } from '../../components/LeafletMap.jsx';
import { useSocket } from '../../lib/socket.js';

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

const TYPE_ICON = { flood: '🌊', earthquake: '🏚️', landslide: '⛰️', cyclone: '🌀', fire: '🔥', other: '⚠️' };

function timeAgo(iso) {
  const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  return `${Math.floor(s / 3600)}h`;
}

function severityCard(sev) {
  return {
    critical: 'border-l-alert-600',
    severe: 'border-l-alert-500',
    moderate: 'border-l-amber-400',
    minor: 'border-l-amber-200',
  }[sev] || 'border-l-base-400';
}

export function NgoDashboardPage() {
  const { session } = useAuth();
  const [state, setState] = useState({ profile: null, alerts: [], team_status: null, dispatches: [], active_posts: [] });
  const [error, setError] = useState('');
  const [claimingId, setClaimingId] = useState(null);
  const [liveMsgs, setLiveMsgs] = useState({});
  const [triageFor, setTriageFor] = useState(null);
  const [victims, setVictims] = useState([]);
  const [now, setNow] = useState(Date.now());

  // Tick for ETA countdowns + "time ago".
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const load = useCallback(async () => {
    if (!session) return;
    try {
      const d = await authed('/api/ngo/dashboard', session.token);
      setState((prev) => ({ ...prev, ...d }));
      if (d.profile) setState((prev) => ({ ...prev, profile: d.profile }));
    } catch (e) {
      setError(e.message);
    }
  }, [session]);

  useEffect(() => { load(); }, [load]);

  // Ref mirror so the socket handler always reads the latest triageFor value.
  const triageForRef = useMemo(() => ({ current: null }), []);
  useEffect(() => { triageForRef.current = triageFor; }, [triageFor, triageForRef]);

  const loadTriage = useCallback(async (postId) => {
    if (!session) return;
    const v = await authed(`/api/ngo/posts/${postId}/triage`, session.token);
    setVictims(v);
  }, [session]);

  // Live Socket.IO feed (alerts that were matched to THIS ngo).
  const { connected, socket } = useSocket({ role: 'ngo', ngoId: session?.ngoId || session?.id });

  useEffect(() => {
    if (!socket) return;
    const onAlertNew = (payload) => {
      setState((prev) => {
        const exists = prev.alerts.some((a) => a.id === payload.alert.id);
        if (exists) return prev;
        return { ...prev, alerts: [{ ...payload.alert, ...payload.post }, ...prev.alerts] };
      });
    };
    const onConfirmed = ({ post_id, count }) => {
      setState((prev) => ({
        ...prev,
        alerts: prev.alerts.map((a) => (a.post_id === post_id ? { ...a, confirmation_count: count } : a)),
      }));
    };
    const onLive = ({ alert_id, message }) => {
      setLiveMsgs((m) => ({ ...m, [alert_id]: { message, at: Date.now() } }));
    };
    const onTriage = ({ post_id }) => {
      if (triageForRef.current === post_id) loadTriage(post_id);
    };
    socket.on('alert:new', onAlertNew);
    socket.on('alert:confirmed', onConfirmed);
    socket.on('alert:live', onLive);
    socket.on('triage:new', onTriage);
    return () => {
      socket.off('alert:new', onAlertNew);
      socket.off('alert:confirmed', onConfirmed);
      socket.off('alert:live', onLive);
      socket.off('triage:new', onTriage);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socket, loadTriage]);

  const openTriage = async (postId) => {
    setTriageFor(postId);
    try {
      await loadTriage(postId);
    } catch { setVictims([]); }
  };

  const claim = async (alertId) => {
    setClaimingId(alertId);
    setError('');
    try {
      const d = await authed(`/api/ngo/alerts/${alertId}/claim`, session.token, { method: 'POST' });
      setState((prev) => ({
        ...prev,
        alerts: prev.alerts.map((a) => (a.id === alertId ? { ...a, status: 'claimed' } : a)),
        dispatches: [{
          id: d.dispatch_id, alert_id: alertId, responder_name: d.responder_name,
          dispatch_status: 'en_route', eta_minutes: d.eta_minutes, route_data: d.route,
          started_at: new Date().toISOString(), post_id: d.tracking?.post?.id,
          disaster_type: d.tracking?.post?.disaster_type, severity_level: d.tracking?.post?.severity_level,
        }, ...prev.dispatches],
      }));
    } catch (e) {
      setError(e.message);
    } finally {
      setClaimingId(null);
    }
  };

  const advance = async (dispatchId) => {
    try {
      const d = await authed(`/api/ngo/dispatches/${dispatchId}/status`, session.token, { method: 'POST' });
      setState((prev) => ({
        ...prev,
        dispatches: prev.dispatches.map((x) => (x.id === dispatchId ? { ...x, dispatch_status: d.status } : x)),
      }));
      if (d.status === 'completed') load();
    } catch (e) {
      setError(e.message);
    }
  };

  const submitTriage = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !triageFor) return;
    const fd = new FormData();
    fd.append(file.type.startsWith('video') ? 'video' : 'photos', file);
    try {
      await authed(`/api/ngo/posts/${triageFor}/triage`, session.token, { method: 'POST', body: fd });
      await loadTriage(triageFor);
      e.target.value = '';
    } catch (err) {
      setError(err.message);
    }
  };

  if (error) return <p className="text-sm text-alert-700">{error}</p>;
  if (!state.profile) return <p className="text-sm text-base-400">Loading dashboard…</p>;

  const { profile, alerts, dispatches, team_status, active_posts } = state;
  const activeDispatch = dispatches.find((d) => d.dispatch_status !== 'completed');

  // Map markers: active incidents + team position.
  const mapMarkers = active_posts
    .filter((p) => !dispatches.some((d) => d.post_id === p.id && d.dispatch_status !== 'completed'))
    .map((p) => ({ id: p.id, lat: p.location_lat, lng: p.location_lng, severity: p.severity_level }));
  if (activeDispatch?.route_data?.waypoints?.length > 1) {
    const wps = activeDispatch.route_data.waypoints;
    wps.forEach((w, i) => {
      if (i > 0 && i < wps.length - 1) mapMarkers.push({ id: `route-${i}`, lat: w[0], lng: w[1], color: '#0d9488' });
    });
  }
  const teamPos = team_status ? { lat: team_status.current_lat, lng: team_status.current_lng } : null;
  const routePolyline = activeDispatch?.route_data?.waypoints?.length > 1 ? activeDispatch.route_data.waypoints : null;

  return (
    <div className="space-y-6">
      {/* Stats */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Active alerts" value={alerts.filter((a) => a.status !== 'claimed' && a.status !== 'dismissed').length} tone="alert" />
        <Stat label="Dispatches in progress" value={dispatches.filter((d) => d.dispatch_status !== 'completed').length} tone="amber" />
        <Stat label="Team status" value={team_status ? team_status.status.replace(/_/g, ' ') : '—'} />
        <Stat label="Live connection" value={connected ? 'Live' : 'Offline'} tone={connected ? 'teal' : 'base'} />
      </div>

      {/* Live feed + route/map side-by-side on desktop */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Alert feed */}
        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-200 px-5 py-4">
            <div>
              <h2 className="font-semibold text-base-900">Live alert feed</h2>
              <p className="text-xs text-base-500">Matched incidents streamed to your console</p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs text-base-500">
              <span className={`h-2 w-2 rounded-full ${connected ? 'bg-safe-500 animate-pulse' : 'bg-base-300'}`} />
              real-time
            </span>
          </div>
          <div className="max-h-[640px] space-y-3 overflow-y-auto p-5">
            {alerts.length === 0 && <p className="card p-5 text-sm text-base-500">No alerts yet — new reports will appear here instantly.</p>}
            {alerts.map((a) => {
              const live = liveMsgs[a.id];
              return (
                <div key={a.id} className={`card border-l-4 ${severityCard(a.severity_level)} p-4`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="text-2xl" aria-hidden>{TYPE_ICON[a.disaster_type]}</span>
                      <div>
                        <p className="font-semibold capitalize text-base-900">{a.disaster_type}</p>
                        <p className="text-xs text-base-400">Reported {timeAgo(a.sent_at)} ago · {a.distance_km != null ? `${a.distance_km} km away` : '—'}</p>
                      </div>
                    </div>
                    <Badge kind="severity" value={a.severity_level} />
                  </div>
                  <p className="mt-2 line-clamp-2 text-sm text-base-600">{a.description}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-base-500">
                    <span className="rounded-full bg-base-100 px-2 py-0.5 font-semibold">
                      🫂 Confirmed by {a.confirmation_count ?? 0} people
                    </span>
                    <Badge kind="status" value={a.status} />
                    {a.is_quick_sos === 1 && <span className="rounded-full bg-alert-600 px-2 py-0.5 font-bold text-white">Quick SOS</span>}
                  </div>
                  {live && (
                    <p className="mt-2 rounded-lg bg-teal-50 px-3 py-1.5 text-xs text-teal-800">📡 {live.message}</p>
                  )}
                  {a.status !== 'claimed' && a.status !== 'dismissed' && (
                    <button
                      onClick={() => claim(a.id)}
                      disabled={claimingId === a.id}
                      className="btn btn-md btn-alert mt-3 w-full"
                    >
                      {claimingId === a.id ? 'Routing…' : 'Respond / Assign to team'}
                    </button>
                  )}
                  {a.status === 'claimed' && (
                    <button onClick={() => openTriage(a.post_id)} className="btn btn-md btn-outline mt-3 w-full">
                      📹 Run triage analysis
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Route + map */}
        <section className="space-y-4">
          <div className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-base-200 px-5 py-4">
              <div>
                <h2 className="font-semibold text-base-900">Live map & route</h2>
                <p className="text-xs text-base-500">Incident markers and responder path</p>
              </div>
              {activeDispatch && <Badge kind="status" value={activeDispatch.dispatch_status} />}
            </div>
            <LeafletMap
              center={teamPos ? [teamPos.lat, teamPos.lng] : [13.0827, 80.2707]}
              zoom={11}
              markers={mapMarkers}
              polyline={routePolyline}
              team={teamPos}
              className="h-72 w-full"
            />
          </div>

          {activeDispatch ? (
            <div className="card p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-50 text-teal-700" aria-hidden>🚒</span>
                  <h3 className="font-semibold text-base-900">{activeDispatch.responder_name}</h3>
                </div>
                <Badge kind="status" value={activeDispatch.dispatch_status} />
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-base-50 p-3">
                  <div className="text-xs text-base-400">ETA</div>
                  <EtaCountdown startedAt={activeDispatch.started_at} etaMinutes={activeDispatch.eta_minutes} now={now} />
                </div>
                <div className="rounded-lg bg-base-50 p-3">
                  <div className="text-xs text-base-400">Distance</div>
                  <div className="font-semibold text-base-900">{activeDispatch.route_data?.distanceKm ?? activeDispatch.route_data?.distance_km ?? '—'} km</div>
                </div>
              </div>

              {activeDispatch.route_data?.hazards?.length > 0 && (
                <div className="mt-3 space-y-1">
                  {activeDispatch.route_data.hazards.map((h, i) => (
                    <p key={i} className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
                      <span aria-hidden>⚠️</span> {h}
                    </p>
                  ))}
                </div>
              )}

              <div className="mt-3">
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-base-400">Turn-by-turn</p>
                <ol className="space-y-1">
                  {(activeDispatch.route_data?.steps || []).slice(0, 6).map((s, i) => (
                    <li key={i} className="flex items-center justify-between rounded bg-base-50 px-3 py-1.5 text-sm text-base-700">
                      <span>{i + 1}. {s.instruction || 'Continue'}{s.name ? ` — ${s.name}` : ''}</span>
                      {s.distance_km ? <span className="text-xs text-base-400">{s.distance_km} km</span> : null}
                    </li>
                  ))}
                </ol>
              </div>

              <div className="mt-3 flex gap-2">
                {activeDispatch.dispatch_status === 'en_route' && (
                  <button onClick={() => advance(activeDispatch.id)} className="btn btn-md btn-primary flex-1">Arrived on scene</button>
                )}
                {activeDispatch.dispatch_status === 'on_scene' && (
                  <button onClick={() => advance(activeDispatch.id)} className="btn btn-md btn-primary flex-1">Mark completed</button>
                )}
              </div>
            </div>
          ) : (
            <div className="card p-5 text-sm text-base-500">
              No active dispatch. Claim an alert to see the smart route, turn-by-turn steps and live ETA.
            </div>
          )}
        </section>
      </div>

      {/* Victim triage */}
      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-base-200 px-5 py-4">
          <div>
            <h2 className="font-semibold text-base-900">Victim triage (CV)</h2>
            <p className="text-xs text-base-500">
              Upload drone/ground footage for a post to auto-detect victims (mock inference in this build).
            </p>
          </div>
          {triageFor && (
            <div className="flex items-center gap-2">
              <span className="text-xs text-base-400">Post #{triageFor}</span>
              <label className="btn btn-md btn-primary cursor-pointer">
                📹 Upload footage
                <input type="file" accept="image/*,video/mp4,video/webm,video/quicktime" hidden onChange={submitTriage} />
              </label>
            </div>
          )}
        </div>
        {!triageFor ? (
          <p className="px-5 py-6 text-sm text-base-500">
            Claim an alert first, then tap <strong>“Run triage analysis”</strong> on that alert to enable uploads.
          </p>
        ) : victims.length === 0 ? (
          <p className="px-5 py-6 text-sm text-base-500">No victims detected yet for this post. Upload footage to start analysis.</p>
        ) : (
          <div className="divide-y divide-base-100">
            {victims.map((v) => (
              <div key={v.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <SeverityDot sev={v.severity} />
                  <div className="min-w-0">
                    <p className="truncate font-medium text-base-900">{v.victim_reference}</p>
                    <p className="text-xs text-base-400">
                      {v.distance_from_incident_m ?? Math.round((Math.abs(v.estimated_lat - (state.active_posts.find((p) => p.id === triageFor)?.location_lat || 0)) * 111000))} m from incident
                    </p>
                  </div>
                </div>
                <div className="ml-auto flex shrink-0 items-center gap-3">
                  <span className="text-xs text-base-400">confidence {Math.round((v.confidence || 0.9) * 100)}%</span>
                  <Badge kind="status" value={v.severity} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function SeverityDot({ sev }) {
  const colors = { critical: 'bg-alert-600', moderate: 'bg-amber-400', minor: 'bg-safe-500' };
  return <span className={`h-3.5 w-3.5 rounded-full ${colors[sev] || 'bg-base-400'}`} />;
}

function EtaCountdown({ startedAt, etaMinutes, now }) {
  const remaining = useMemo(() => {
    const target = new Date(startedAt).getTime() + (etaMinutes || 1) * 60000;
    return Math.max(0, Math.round((target - now) / 1000));
  }, [startedAt, etaMinutes, now]);
  const mm = String(Math.floor(remaining / 60)).padStart(2, '0');
  const ss = String(remaining % 60).padStart(2, '0');
  return (
    <div className="font-semibold text-base-900 tabular-nums">
      {mm}:{ss}
    </div>
  );
}

function Stat({ label, value, tone = 'base' }) {
  const tones = { base: 'text-base-900', alert: 'text-alert-600', amber: 'text-amber-700', teal: 'text-safe-700' };
  return (
    <div className="card p-4">
      <div className={`text-2xl font-extrabold capitalize ${tones[tone]}`}>{value}</div>
      <div className="mt-0.5 text-sm text-base-600">{label}</div>
    </div>
  );
}