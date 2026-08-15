import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { Badge, DisasterType } from '../../components/Badge.jsx';
import { QrCode } from '../../components/QrCode.jsx';

const VERIFY_BASE = `${window.location.origin}/verify/`;

export function NgoDispatchesPage() {
  const { session } = useAuth();
  const [dispatches, setDispatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [qrFor, setQrFor] = useState(null); // dispatch id with an open QR

  useEffect(() => {
    if (!session) return;
    const load = async () => {
      try {
        const res = await fetch('/api/ngo/dispatches', {
          headers: { Authorization: `Bearer ${session.token}` },
        });
        setDispatches(await res.json());
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [session]);

  return (
    <div className="card">
      <div className="border-b border-base-200 px-5 py-4">
        <h2 className="font-semibold text-base-900">Dispatches</h2>
        <p className="text-xs text-base-500">
          Responders, ETA and route data. Tap a QR icon to show the on-scene verification code.
        </p>
      </div>
      {loading ? (
        <p className="px-5 py-6 text-sm text-base-400">Loading…</p>
      ) : dispatches.length === 0 ? (
        <p className="px-5 py-6 text-sm text-base-500">No dispatches yet.</p>
      ) : (
        <ul className="divide-y divide-base-100">
          {dispatches.map((d) => (
            <li key={d.id} className="px-5 py-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium text-base-900">{d.responder_name}</p>
                    <Badge kind="status" value={d.dispatch_status} />
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-base-500">
                    <DisasterType type={d.disaster_type} />
                    {d.eta_minutes != null && <span>ETA {d.eta_minutes} min</span>}
                    {d.responder_verification_token && (
                      <button
                        type="button"
                        onClick={() => setQrFor(qrFor === d.id ? null : d.id)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 underline"
                      >
                        {qrFor === d.id ? 'Hide QR' : 'Show verify QR'}
                      </button>
                    )}
                  </div>
                </div>
                <div className="text-right text-xs text-base-500">
                  <div>Started {new Date(d.started_at).toLocaleTimeString()}</div>
                  {d.completed_at && <div>Completed {new Date(d.completed_at).toLocaleTimeString()}</div>}
                </div>
              </div>

              {qrFor === d.id && d.responder_verification_token && (
                <div className="mt-3 flex flex-col items-start gap-4 rounded-xl bg-base-50 p-4 sm:flex-row sm:items-center">
                  <QrCode value={`${VERIFY_BASE}${d.responder_verification_token}`} size={110} />
                  <div className="text-sm">
                    <p className="font-semibold text-base-800">On-scene verification</p>
                    <p className="mt-1 text-xs text-base-500">
                      Show this code to officials at the scene. They scan it to confirm your team is the authorised
                      responder.
                    </p>
                    <a
                      href={`${VERIFY_BASE}${d.responder_verification_token}`}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-2 inline-block text-xs font-semibold text-teal-700 underline"
                    >
                      Open verification link →
                    </a>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}