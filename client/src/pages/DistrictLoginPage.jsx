import { TwoStepLogin } from '../components/TwoStepLogin.jsx';

const api = {
  step1: (body) =>
    fetch('/api/auth/district/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'Login failed');
        return d;
      }),
  verify: (body) =>
    fetch('/api/auth/district/verify-otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'Verification failed');
        return d;
      }),
};

export function DistrictLoginPage() {
  return (
    <div className="relative overflow-hidden bg-base-50">
      <div className="pointer-events-none absolute inset-0 [background-image:radial-gradient(circle_at_20%_10%,rgba(13,148,136,0.08)_0,transparent_45%),radial-gradient(circle_at_80%_90%,rgba(214,51,45,0.08)_0,transparent_45%)]" />
      <div className="relative mx-auto flex min-h-screen w-full max-w-md flex-col justify-center px-4 py-12">
        <TwoStepLogin
          title="District Official Login"
          subtitle="Restricted to authorized district administration accounts."
          step1={api.step1}
          verify={api.verify}
          successPath="/district/overview"
          role="district_official"
        />
      </div>
    </div>
  );
}
