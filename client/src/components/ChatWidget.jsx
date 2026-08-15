import { useEffect, useRef, useState } from 'react';
import { getSessionId } from '../lib/session.js';

/** Floating in-app AI assistant ("Saarthi") for citizens. No login. */
export function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState([]); // { role: 'user'|'assistant', text }
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const scrollRef = useRef(null);

  const send = async (e) => {
    e?.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    setInput('');
    setMsgs((m) => [...m, { role: 'user', text }]);
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/public/assistant/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, session_id: getSessionId() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Assistant unavailable');
      setMsgs((m) => [...m, { role: 'assistant', text: data.reply }]);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [msgs, open]);

  return (
    <>
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="fixed bottom-6 left-6 z-40 flex items-center gap-2 rounded-full bg-teal-700 px-4 py-3 font-semibold text-white shadow-lg shadow-teal-700/40 transition-transform hover:scale-105"
          aria-label="Ask the assistant"
        >
          <span className="text-lg">🤖</span>
          Ask Saarthi
        </button>
      )}

      {open && (
        <div className="fixed bottom-6 left-6 z-50 flex w-[340px] max-w-[calc(100vw-3rem)] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-base-200">
          <div className="flex items-center justify-between bg-teal-700 px-4 py-3 text-white">
            <div>
              <p className="font-bold">🤖 Suraksha Saarthi</p>
              <p className="text-[11px] text-teal-100">AI assistant — shelters, first aid, incidents</p>
            </div>
            <button onClick={() => setOpen(false)} className="text-lg leading-none" aria-label="close">×</button>
          </div>

          <div ref={scrollRef} className="h-64 space-y-2 overflow-y-auto bg-base-50 p-3">
            <div className="max-w-[85%] rounded-xl rounded-tl-none bg-white px-3 py-2 text-sm text-base-700 ring-1 ring-base-200">
              Hello! I can help with shelters, active incidents, first aid and reporting. How can I help?
            </div>
            {msgs.map((m, i) => (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] whitespace-pre-line rounded-xl px-3 py-2 text-sm ${
                    m.role === 'user'
                      ? 'rounded-br-none bg-teal-700 text-white'
                      : 'rounded-tl-none bg-white text-base-700 ring-1 ring-base-200'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            ))}
            {busy && (
              <div className="flex justify-start">
                <div className="rounded-xl rounded-tl-none bg-white px-3 py-2 text-sm text-base-400 ring-1 ring-base-200">
                  …
                </div>
              </div>
            )}
          </div>

          {error && <p className="px-3 pt-1 text-xs text-alert-700">{error}</p>}

          <form onSubmit={send} className="flex items-center gap-2 border-t border-base-200 p-2">
            <input
              className="input flex-1"
              placeholder="Ask about shelters, first aid…"
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button type="submit" disabled={busy || !input.trim()} className="btn btn-md btn-teal px-3">
              Send
            </button>
          </form>
        </div>
      )}
    </>
  );
}