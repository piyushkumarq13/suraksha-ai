import { useState } from 'react';

/**
 * Optional citizen convenience account (magic-code style: email + OTP, no password).
 * This is NOT required for anything. It only unlocks "My Reports" history
 * across devices. Reporting, tracking, shelters all work anonymously without it.
 */
export function CitizenLoginPage() {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({});
  const [devCode, setDevCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const post = (url, body) =>
    fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(
      async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'Something went wrong');
        return d;
      }
    );

  const requestCode = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await post('/api/auth/citizen/request', form);
      setDevCode(res.devCode || '');
      setStep(2);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await post('/api/auth/citizen/verify', form);
      // Citizen convenience token — stored apart from NGO/district sessions, never required.
      localStorage.setItem('suraksha_citizen', JSON.stringify({ token: res.token, citizenId: res.citizenId }));
      setDone(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative overflow-hidden bg-base-50">
      <div className="pointer-events-none absolute inset-0 [background-image:radial-gradient(circle_at_20%_10%,rgba(13,148,136,0.08)_0,transparent_45%),radial-gradient(circle_at_80%_90%,rgba(214,51,45,0.08)_0,transparent_45%)]" />
      <div className="relative mx-auto w-full max-w-md px-4 py-12 sm:py-16">
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <strong>Optional.</strong> You never need this to report, track, or use any Suraksha feature. It simply lets you
          see your own report history across devices.
        </div>

        <div className="card mt-6 p-6 sm:p-8">
          <h1 className="text-xl font-bold tracking-tight text-base-900">Optional citizen account</h1>

          {done ? (
            <div className="mt-4 rounded-lg border border-safe-200 bg-safe-50 p-4 text-sm text-safe-800">
              Signed in as <span className="font-semibold">{form.email}</span>. The "My Reports" history view arrives in
              Prompt 2. You can continue using the platform anonymously — this just remembers your reports.
            </div>
          ) : step === 1 ? (
            <form onSubmit={requestCode} className="mt-4 space-y-4">
              <div>
                <label className="label" htmlFor="cit-email">Email</label>
                <input
                  id="cit-email"
                  className="input"
                  type="email"
                  required
                  autoComplete="email"
                  value={form.email || ''}
                  onChange={set('email')}
                />
              </div>
              <div>
                <label className="label" htmlFor="cit-name">Name (optional)</label>
                <input id="cit-name" className="input" value={form.name || ''} onChange={set('name')} />
              </div>
              {error && (
                <div className="rounded-lg border border-alert-200 bg-alert-50 px-3 py-2.5 text-sm text-alert-700">
                  {error}
                </div>
              )}
              <button className="btn btn-lg btn-primary w-full" disabled={busy}>
                {busy ? 'Sending…' : 'Send me a login code'}
              </button>
            </form>
          ) : (
            <form onSubmit={verify} className="mt-4 space-y-4">
              <div className="text-center">
                <label className="label" htmlFor="cit-code">6-digit code</label>
                <input
                  id="cit-code"
                  className="input py-3.5 text-center text-2xl font-semibold tracking-[0.35em]"
                  inputMode="numeric"
                  maxLength={6}
                  pattern="\d{6}"
                  required
                  autoFocus
                  value={form.code || ''}
                  onChange={set('code')}
                  placeholder="·······"
                />
                <p className="mt-2 text-xs text-base-400">Enter the 6 digits sent to {form.email || 'your email'}.</p>
              </div>
              {devCode && (
                <p className="text-center text-sm text-base-500">
                  Dev code: <span className="font-bold text-base-900">{devCode}</span>
                </p>
              )}
              {error && (
                <div className="rounded-lg border border-alert-200 bg-alert-50 px-3 py-2.5 text-sm text-alert-700">
                  {error}
                </div>
              )}
              <button className="btn btn-lg btn-primary w-full" disabled={busy}>
                {busy ? 'Verifying…' : 'Verify & continue'}
              </button>
              <button
                type="button"
                className="w-full text-center text-sm font-medium text-base-500 transition-colors hover:text-base-800"
                onClick={() => {
                  setStep(1);
                  setError('');
                }}
              >
                ← Back
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
