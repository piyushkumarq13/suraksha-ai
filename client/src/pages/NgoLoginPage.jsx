import { Link } from 'react-router-dom';
import { TwoStepLogin } from '../components/TwoStepLogin.jsx';

const api = {
  ngoStep1: (body) =>
    fetch('/api/auth/ngo/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'Login failed');
        return d;
      }),
  ngoVerify: (body) =>
    fetch('/api/auth/ngo/verify-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'Verification failed');
        return d;
      }),
};

export function NgoLoginPage() {
  return (
    <div className="relative overflow-hidden bg-base-50">
      <div className="pointer-events-none absolute inset-0 [background-image:radial-gradient(circle_at_20%_10%,rgba(13,148,136,0.08)_0,transparent_45%),radial-gradient(circle_at_80%_90%,rgba(214,51,45,0.08)_0,transparent_45%)]" />
      <div className="relative mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-12">
        <TwoStepLogin
          title="NGO / Rescue Team Login"
          subtitle="For registered rescue teams and organizations only. Citizens never need to log in."
          step1={api.ngoStep1}
          verify={api.ngoVerify}
          successPath="/ngo/dashboard"
          role="ngo"
        />
        <p className="mt-6 text-center text-sm text-base-600">
          New team?{' '}
          <Link to="/ngo/register" className="font-semibold text-alert-600 hover:underline">
            Register your organization
          </Link>
        </p>
      </div>
    </div>
  );
}
