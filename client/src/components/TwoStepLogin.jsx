import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

/**
 * Two-step login: email+password, then a 6-digit email OTP.
 * In dev mode the API returns the code (devCode) so the flow is testable end-to-end.
 */
export function TwoStepLogin({ title, subtitle, step1, verify, successPath, extraFields, role }) {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  const [form, setForm] = useState({});
  const [devCode, setDevCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPw, setShowPw] = useState(false);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submitPassword = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await step1(form);
      if (res.needsOtp) {
        setDevCode(res.devCode || '');
        setStep(2);
      } else if (res.token) {
        login({ ...res, role });
        navigate(successPath, { replace: true });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const submitOtp = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await verify({ ...form, code: form.code });
      login({ ...res, role });
      navigate(successPath, { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const resendCode = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await step1(form);
      setDevCode(res.devCode || '');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-full">
      <h1 className="text-2xl font-bold tracking-tight text-base-900">{title}</h1>
      <p className="mt-1.5 text-sm text-base-600">{subtitle}</p>

      <div className="card mt-6 p-6 sm:p-8">
        {step === 1 ? (
          <form onSubmit={submitPassword} className="space-y-4">
            <div>
              <label className="label" htmlFor="tsl-email">Email</label>
              <input
                id="tsl-email"
                className="input"
                type="email"
                required
                autoComplete="email"
                value={form.email || ''}
                onChange={set('email')}
              />
            </div>
            <div>
              <label className="label" htmlFor="tsl-password">Password</label>
              <div className="relative">
                <input
                  id="tsl-password"
                  className="input pr-11"
                  type={showPw ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={form.password || ''}
                  onChange={set('password')}
                />
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPw((s) => !s)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-base-400 hover:text-base-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-base-300"
                >
                  {showPw ? '🙈' : '👁️'}
                </button>
              </div>
            </div>
            {extraFields}
            {error && (
              <div className="rounded-lg border border-alert-200 bg-alert-50 px-3 py-2.5 text-sm text-alert-700">
                {error}
              </div>
            )}
            <button type="submit" className="btn btn-lg btn-primary w-full" disabled={busy}>
              {busy ? 'Checking…' : 'Continue'}
            </button>
          </form>
        ) : (
          <form onSubmit={submitOtp} className="space-y-4">
            <div className="rounded-lg border border-teal-200 bg-teal-50 p-3 text-sm text-teal-800">
              A 6-digit code was emailed to you. In dev mode it also appears here / in the server console.
            </div>
            <div className="text-center">
              <label className="label" htmlFor="tsl-code">6-digit code</label>
              <input
                id="tsl-code"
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
            <button type="submit" className="btn btn-lg btn-primary w-full" disabled={busy}>
              {busy ? 'Verifying…' : 'Verify & sign in'}
            </button>
            <div className="flex items-center justify-between gap-2 pt-1 text-sm">
              <button
                type="button"
                className="text-base-500 transition-colors hover:text-base-800"
                onClick={() => {
                  setStep(1);
                  setError('');
                }}
              >
                ← Back to password
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={resendCode}
                className="font-semibold text-alert-600 transition-colors hover:text-alert-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Resend code
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
