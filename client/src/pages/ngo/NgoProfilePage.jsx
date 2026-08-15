import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';

async function authed(path, token) {
  const res = await fetch(path, { headers: { Authorization: `Bearer ${token}` } });
  const d = await res.json();
  if (!res.ok) throw new Error(d.error || 'Failed to load profile');
  return d;
}

const TYPE_LABEL = {
  ngo: 'NGO',
  govt_rescue: 'Govt Rescue',
  hospital: 'Hospital',
  fire_service: 'Fire Service',
};

export function NgoProfilePage() {
  const { session } = useAuth();
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!session) return;
    authed('/api/ngo/dashboard', session.token)
      .then((d) => setProfile(d.profile || null))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [session]);

  if (loading) return <p className="text-sm text-base-400">Loading profile…</p>;
  if (error) return <p className="text-sm text-alert-700">{error}</p>;
  if (!profile) return <p className="text-sm text-base-500">No profile data available.</p>;

  const typeLabel = TYPE_LABEL[profile.type] || profile.type || '—';
  const verified = profile.verified === 1;

  return (
    <div className="space-y-5">
      <div className="card overflow-hidden">
        <div className="flex items-start gap-4 border-b border-base-200 bg-base-50/50 px-5 py-5">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-teal-600 text-xl text-white" aria-hidden>🏢</span>
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-base-900">Organization Profile</h2>
            <p className="mt-0.5 text-sm text-base-600">{profile.name}</p>
          </div>
        </div>
        <dl className="grid grid-cols-1 gap-px bg-base-100 p-5 sm:grid-cols-2">
          <Field k="Organization name" v={profile.name || '—'} />
          <Field k="Type" v={typeLabel} />
          <Field
            k="Verification status"
            v={
              verified
                ? <span className="inline-flex items-center rounded-full bg-teal-100 px-2.5 py-0.5 text-xs font-semibold text-teal-800">Verified</span>
                : <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">Pending</span>
            }
          />
          <Field k="Service radius" v={profile.service_radius_km != null ? `${profile.service_radius_km} km` : '—'} />
          <Field k="HQ latitude" v={profile.headquarters_lat != null ? Number(profile.headquarters_lat).toFixed(4) : '—'} />
          <Field k="HQ longitude" v={profile.headquarters_lng != null ? Number(profile.headquarters_lng).toFixed(4) : '—'} />
        </dl>
      </div>

      <div className="card p-5">
        <h3 className="text-sm font-semibold text-base-900">Specializations</h3>
        {profile.specializations && profile.specializations.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {profile.specializations.map((s, i) => (
              <span key={i} className="rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800">
                {s}
              </span>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-sm text-base-500">No specializations listed.</p>
        )}
      </div>
    </div>
  );
}

function Field({ k, v }) {
  return (
    <div className="bg-white p-4">
      <dt className="text-xs font-semibold uppercase tracking-wide text-base-400">{k}</dt>
      <dd className="mt-1 font-medium text-base-900">{v}</dd>
    </div>
  );
}
