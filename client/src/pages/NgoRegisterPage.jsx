import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

const TYPES = ['ngo', 'govt_rescue', 'hospital', 'fire_service'];
const SPECIALIZATIONS = [
  'flood_rescue', 'search_and_rescue', 'evacuation', 'fire_response', 'medical_triage',
  'critical_care', 'ambulance', 'collapsed_structure', 'hazmat', 'landslide_response',
  'debris_search', 'cyclone_evacuation', 'shelter_management', 'heavy_lifting',
];

export function NgoRegisterPage() {
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [from, setFrom] = useState(() => ({
    name: '', type: 'ngo', registration_number: '', contact_name: '', contact_phone: '',
    email: '', password: '', service_radius_km: '', ambulance_count: 0, volunteer_count: 0,
    specializations: [],
  }));

  const set = (k) => (e) => setFrom((f) => ({ ...f, [k]: e.target.value }));
  const toggleSpec = (spec) =>
    setFrom((f) => ({
      ...f,
      specializations: f.specializations.includes(spec)
        ? f.specializations.filter((s) => s !== spec)
        : [...f.specializations, spec],
    }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/auth/ngo/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...from, service_radius_km: Number(from.service_radius_km) || 0 }),
      }).then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || 'Registration failed');
        return d;
      });
      navigate('/ngo/register/success', { state: { id: res.id } });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div className="relative overflow-hidden bg-base-50">
      <div className="pointer-events-none absolute inset-0 [background-image:radial-gradient(circle_at_20%_10%,rgba(13,148,136,0.08)_0,transparent_45%),radial-gradient(circle_at_80%_90%,rgba(214,51,45,0.08)_0,transparent_45%)]" />
      <div className="relative mx-auto w-full max-w-lg px-4 py-10 sm:py-14">
        <h1 className="text-2xl font-bold tracking-tight text-base-900">Register your team</h1>
        <p className="mt-1.5 text-sm text-base-600">
          Open to any rescue organization. Registration starts unverified — a district official must approve it before you
          can log in. No login needed to submit.
        </p>

        <form onSubmit={submit} className="card mt-6 space-y-8 p-6 sm:p-8">
          <section className="space-y-5">
            <h2 className="border-b border-base-100 pb-2 text-sm font-semibold uppercase tracking-wide text-base-500">
              Organization details
            </h2>
            <div>
              <label className="label">Organization name *</label>
              <input className="input" required value={from.name} onChange={set('name')} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label">Type *</label>
                <select className="input" value={from.type} onChange={set('type')}>
                  {TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Registration number</label>
                <input className="input" value={from.registration_number} onChange={set('registration_number')} />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="label">Service radius (km)</label>
                <input className="input" type="number" min="0" value={from.service_radius_km} onChange={set('service_radius_km')} />
              </div>
              <div>
                <label className="label">HQ lat</label>
                <input className="input" type="number" step="any" value={from.headquarters_lat} onChange={set('headquarters_lat')} />
              </div>
              <div>
                <label className="label">HQ lng</label>
                <input className="input" type="number" step="any" value={from.headquarters_lng} onChange={set('headquarters_lng')} />
              </div>
            </div>
          </section>

          <section className="space-y-5">
            <h2 className="border-b border-base-100 pb-2 text-sm font-semibold uppercase tracking-wide text-base-500">
              Capabilities
            </h2>
            <div>
              <label className="label">Specializations</label>
              <div className="flex flex-wrap gap-2">
                {SPECIALIZATIONS.map((s) => {
                  const on = from.specializations.includes(s);
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => toggleSpec(s)}
                      aria-pressed={on}
                      className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                        on
                          ? 'border-teal-500 bg-teal-50 text-teal-800'
                          : 'border-base-300 bg-white text-base-600 hover:bg-base-100'
                      }`}
                    >
                      {on ? '✓ ' : ''}
                      {s.replace(/_/g, ' ')}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label">Ambulances</label>
                <input className="input" type="number" min="0" value={from.ambulance_count} onChange={set('ambulance_count')} />
              </div>
              <div>
                <label className="label">Volunteers</label>
                <input className="input" type="number" min="0" value={from.volunteer_count} onChange={set('volunteer_count')} />
              </div>
            </div>
          </section>

          <section className="space-y-5">
            <h2 className="border-b border-base-100 pb-2 text-sm font-semibold uppercase tracking-wide text-base-500">
              Contact & login
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label">Contact name</label>
                <input className="input" value={from.contact_name} onChange={set('contact_name')} />
              </div>
              <div>
                <label className="label">Contact phone</label>
                <input className="input" value={from.contact_phone} onChange={set('contact_phone')} />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label">Login email *</label>
                <input className="input" type="email" required value={from.email} onChange={set('email')} />
              </div>
              <div>
                <label className="label">Password *</label>
                <input className="input" type="password" required minLength={6} value={from.password} onChange={set('password')} />
              </div>
            </div>
          </section>

          {error && (
            <div className="rounded-lg border border-alert-200 bg-alert-50 px-3 py-2.5 text-sm text-alert-700">
              {error}
            </div>
          )}
          <button type="submit" className="btn btn-lg btn-primary w-full" disabled={busy}>
            {busy ? 'Submitting…' : 'Submit registration'}
          </button>
          <p className="text-center text-sm text-base-500">
            Already registered?{' '}
            <Link to="/ngo/login" className="font-semibold text-alert-600 hover:underline">
              Log in
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}

export function NgoRegisterSuccess() {
  return (
    <div className="relative overflow-hidden bg-base-50">
      <div className="pointer-events-none absolute inset-0 [background-image:radial-gradient(circle_at_20%_10%,rgba(13,148,136,0.08)_0,transparent_45%),radial-gradient(circle_at_80%_90%,rgba(214,51,45,0.08)_0,transparent_45%)]" />
      <div className="relative mx-auto flex min-h-screen w-full max-w-md flex-col items-center justify-center px-4 py-24 text-center">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-teal-100 text-3xl text-teal-700">✓</div>
        <h1 className="mt-5 text-2xl font-bold tracking-tight text-base-900">Registration submitted</h1>
        <p className="mt-2 max-w-sm text-sm text-base-600">
          Your team is now <span className="font-semibold">pending verification</span> by a district official. You'll be able
          to log in once it's approved.
        </p>
        <Link to="/ngo/login" className="btn btn-md btn-primary mt-6">
          Go to NGO login
        </Link>
      </div>
    </div>
  );
}
