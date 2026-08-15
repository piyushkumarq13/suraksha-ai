import { useEffect, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { io } from 'socket.io-client';
import { Badge, DisasterType } from '../components/Badge.jsx';
import { SOCKET_BASE } from '../lib/socket.js';

const PHASE_LABEL = {
  matching: { text: 'Matching you to nearby help…', color: 'text-amber-700', dot: 'bg-amber-500 animate-pulse' },
  claimed: { text: 'A rescue team is on the way', color: 'text-teal-700', dot: 'bg-teal-500 animate-pulse' },
  en_route: { text: 'Team en route to you', color: 'text-teal-700', dot: 'bg-teal-500 animate-pulse' },
  on_scene: { text: 'Team on scene', color: 'text-safe-700', dot: 'bg-safe-500' },
  completed: { text: 'Response completed', color: 'text-safe-700', dot: 'bg-safe-500' },
  resolved: { text: 'Incident resolved', color: 'text-safe-700', dot: 'bg-safe-500' },
};

function getSessionId() {
  let id = localStorage.getItem('suraksha_session_id');
  if (!id) {
    id = `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem('suraksha_session_id', id);
  }
  return id;
}

/** Live, public tracking for a report. Anonymous — anyone with the link can open it. */
export function TrackByTokenPage() {
  const { token = '' } = useParams();
  const [data, setData] = useState(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState('');
  const [liveMsg, setLiveMsg] = useState('');
  const sessionId = useRef(getSessionId()).current;
  const dataRef = useRef(null);
  dataRef.current = data;

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/disasters/track/${token}`)
      .then(async (r) => {
        if (r.status === 404) { if (active) setNotFound(true); return; }
        const d = await r.json();
        if (active) setData(d);
      })
      .catch(() => { if (active) setNotFound(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  // Live updates via Socket.IO, joined by tracking_token. Any visitor can connect.
  useEffect(() => {
    const socket = io(SOCKET_BASE, { transports: ['websocket'], auth: { trackingToken: token } });
    socket.on('connect', () => socket.emit('join:tracking', token));
    socket.on('report:update', (payload) => {
      if (payload.live_message) setLiveMsg(payload.live_message);
      if (!dataRef.current || payload.message) {
        setToast(payload.message || 'Status updated');
      }
      if (payload.phase || payload.post || payload.alerts || payload.dispatches) {
        setData(payload); // full payload pushed by server on dispatch changes
      } else {
        // partial live ping — refetch authoritative state
        fetch(`/api/disasters/track/${token}`).then((r) => r.json()).then(setData).catch(() => {});
      }
    });
    return () => socket.disconnect();
  }, [token]);

  const confirm = async () => {
    if (!data) return;
    const res = await fetch(`/api/disasters/${data.post.id}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: sessionId }),
    });
    const d = await res.json();
    setToast(d.already ? 'You already confirmed this.' : `Thank you — confirmed by ${d.count} people now.`);
    setData((prev) => (prev ? { ...prev, post: { ...prev.post, confirmation_count: d.count } } : prev));
  };

  if (loading) return <div className="mx-auto max-w-2xl px-4 py-16 text-center text-base-400">Loading your report…</div>;
  if (notFound) return (
    <div className="mx-auto max-w-md px-4 py-20 text-center">
      <p className="text-xl font-bold text-base-900">Report not found</p>
      <p className="mt-2 text-sm text-base-600">The tracking link may be incorrect or expired.</p>
      <Link to="/track" className="btn btn-md btn-primary mt-6">Open another report</Link>
    </div>
  );
  if (!data) return null;

  const { post, phase, alerts = [], dispatches = [] } = data;
  const ph = PHASE_LABEL[phase] || PHASE_LABEL.matching;
  const time = new Date(post.created_at).toLocaleString();

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-xl font-bold text-base-900">
          <span aria-hidden>📍</span> Live Report
        </h1>
        <button onClick={() => {
          navigator.clipboard?.writeText(location.href);
          setToast('Tracking link copied!');
        }} className="btn btn-md btn-outline text-xs">
          🔗 Copy link
        </button>
      </div>

      {/* Live status */}
      <div className="card mt-4 p-5">
        <div className="flex items-center gap-3">
          <span className={`h-3 w-3 rounded-full ${ph.dot}`} />
          <div>
            <p className={`text-lg font-bold ${ph.color}`}>{ph.text}</p>
            <p className="text-xs text-base-400">Reported at {time}</p>
          </div>
        </div>
        {liveMsg && <p className="mt-3 rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-800">📡 {liveMsg}</p>}
      </div>

      {/* Report summary */}
      <div className="card mt-4 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-base-200 bg-base-50 px-5 py-4">
          <DisasterType type={post.disaster_type} />
          <Badge kind="severity" value={post.severity_level} />
          {post.is_quick_sos === 1 && <span className="rounded-full bg-alert-600 px-2.5 py-0.5 text-xs font-bold text-white">Quick SOS</span>}
        </div>
        <div className="space-y-3 px-5 py-4 text-sm">
          <p className="text-base-700">{post.description}</p>
          {post.media?.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {post.media.map((m, i) => (
                m.match(/\.(mp4|webm|mov)$/i)
                  ? <video key={i} src={m} controls className="h-28 w-28 rounded-lg object-cover" />
                  : <img key={i} src={m} alt="report" className="h-28 w-28 rounded-lg object-cover" />
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Info label="Affected" value={post.affected_population ?? 'Unknown'} />
            <Info label="Confirmations" value={post.confirmation_count} />
            <Info label="Type" value={post.is_quick_sos ? 'Quick SOS' : 'Standard'} />
            <Info label="Coordinates" value={`${post.location_lat?.toFixed(4)}, ${post.location_lng?.toFixed(4)}`} />
          </div>
        </div>
      </div>

      {/* Crowd verification */}
      <div className="card mt-4 flex items-center justify-between p-5">
        <div>
          <p className="font-semibold text-base-900">See this too?</p>
          <p className="text-xs text-base-500">One tap, no login. Verified reports reach rescue teams faster.</p>
        </div>
        <button onClick={confirm} className="btn btn-md btn-primary">
          ✅ I see this too
        </button>
      </div>

      {/* Responders */}
      <div className="card mt-4">
        <div className="flex items-center gap-2 border-b border-base-200 px-5 py-3 font-semibold text-base-900">
          <span aria-hidden>🚨</span> Responding teams
        </div>
        {alerts.length === 0 ? (
          <p className="px-5 py-4 text-sm text-base-500">No rescue teams matched yet — help is being routed.</p>
        ) : (
          <ul className="divide-y divide-base-100">
            {alerts.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                <span className="font-medium text-base-800">{a.ngo_name}</span>
                <div className="flex items-center gap-3">
                  <span className="text-base-500">{a.distance_km != null ? `${a.distance_km} km` : '—'}</span>
                  <Badge kind="status" value={a.status} />
                </div>
              </li>
            ))}
          </ul>
        )}
        {dispatches.length > 0 && (
          <div className="border-t border-base-100 px-5 py-3">
            <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-base-400">
              <span aria-hidden>🛟</span> Dispatch
            </p>
            {dispatches.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-1 text-sm">
                <span className="text-base-700">{d.responder_name}</span>
                <div className="flex items-center gap-3">
                  {d.eta_minutes != null && <span className="text-base-500">ETA ~{d.eta_minutes} min</span>}
                  <Badge kind="status" value={d.status} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {toast && <p className="mt-4 rounded-lg bg-safe-100 px-3 py-2 text-center text-sm text-safe-800">{toast}</p>}
    </div>
  );
}

function Info({ label, value }) {
  return (
    <div className="rounded-lg bg-base-50 p-3">
      <div className="text-xs text-base-400">{label}</div>
      <div className="font-medium text-base-800">{value}</div>
    </div>
  );
}