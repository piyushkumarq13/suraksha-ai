import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';

export function DistrictBroadcastsPage() {
  const { session } = useAuth();
  const [broadcasts, setBroadcasts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [channel, setChannel] = useState('sms');
  const [recipientGroup, setRecipientGroup] = useState('all');
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState('');

  const load = async () => {
    try {
      const res = await fetch('/api/district/broadcasts', {
        headers: { Authorization: `Bearer ${session.token}` },
      });
      setBroadcasts(await res.json());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!session) return;
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  const send = async (e) => {
    e.preventDefault();
    if (!message.trim()) return;
    setBusy(true);
    setFlash('');
    try {
      const res = await fetch('/api/district/broadcasts', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel, message_text: message.trim(), recipient_group: recipientGroup }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Failed to send');
      setBroadcasts((prev) => [d, ...prev]);
      setMessage('');
      setFlash('Broadcast sent — pushed live to citizens.');
      setTimeout(() => setFlash(''), 3000);
    } catch (err) {
      setFlash(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="card p-5 sm:p-6">
        <h2 className="flex items-center gap-2 font-semibold text-base-900">
          <span aria-hidden>📢</span> Compose a public broadcast
        </h2>
        <p className="text-xs text-base-500">
          Sent instantly to citizens via the chosen channel (SMS / WhatsApp / push / email adapters are stubbed — the
          live socket push is real).
        </p>
        <form onSubmit={send} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Channel</label>
              <select className="input" value={channel} onChange={(e) => setChannel(e.target.value)}>
                <option value="sms">SMS</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="push">Push</option>
                <option value="email">Email</option>
              </select>
            </div>
            <div>
              <label className="label">Recipient group</label>
              <input
                className="input"
                placeholder="e.g. coastal_zone / north_zone / all"
                value={recipientGroup}
                onChange={(e) => setRecipientGroup(e.target.value)}
              />
            </div>
          </div>
          <div>
            <label className="label">Message</label>
            <textarea
              className="input min-h-[90px]"
              placeholder="e.g. Cyclone warning: evacuate low-lying areas now, shelter opens at the government school."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              required
            />
          </div>
          {flash && <p className="rounded-lg bg-teal-50 px-3 py-2 text-sm font-medium text-teal-700">{flash}</p>}
          <button type="submit" disabled={busy} className="btn btn-lg btn-teal w-full">
            {busy ? 'Sending…' : '📢 Send broadcast'}
          </button>
        </form>
      </div>

      <div className="card">
        <div className="border-b border-base-200 px-5 py-4">
          <h2 className="flex items-center gap-2 font-semibold text-base-900">
            <span aria-hidden>🗂️</span> Sent broadcasts
          </h2>
        </div>
        {loading ? (
          <p className="px-5 py-6 text-sm text-base-400">Loading…</p>
        ) : broadcasts.length === 0 ? (
          <p className="px-5 py-6 text-sm text-base-500">No broadcasts sent yet.</p>
        ) : (
          <ul className="divide-y divide-base-100">
            {broadcasts.map((b) => (
              <li key={b.id} className="px-5 py-3.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="rounded-full bg-base-900 px-2.5 py-1 text-xs font-semibold uppercase text-white">
                    {b.channel}
                  </span>
                  <span className="text-xs text-base-500">{b.sent_at ? new Date(b.sent_at).toLocaleString() : '—'}</span>
                </div>
                <p className="mt-2 text-sm text-base-700">{b.message_text}</p>
                {b.recipient_group && (
                  <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-base-100 px-2.5 py-0.5 text-xs text-base-500">
                    <span aria-hidden>👥</span> {b.recipient_group}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}