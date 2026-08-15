import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LeafletMap } from '../components/LeafletMap.jsx';
import { VoiceSosLine } from '../components/VoiceSosLine.jsx';
import { enqueueReport } from '../lib/offline.js';
import { getSessionId } from '../lib/session.js';

const DISASTERS = [
  { value: 'flood', icon: '🌊', label: 'Flood' },
  { value: 'earthquake', icon: '🏚️', label: 'Earthquake' },
  { value: 'landslide', icon: '⛰️', label: 'Landslide' },
  { value: 'cyclone', icon: '🌀', label: 'Cyclone' },
  { value: 'fire', icon: '🔥', label: 'Fire' },
  { value: 'other', icon: '⚠️', label: 'Other' },
];

const SEVERITIES = [
  { value: 'minor', label: 'Minor' },
  { value: 'moderate', label: 'Moderate' },
  { value: 'severe', label: 'Severe' },
  { value: 'critical', label: 'Critical' },
];

const LANGUAGES = [
  { code: 'hi', label: 'हिन्दी (Hindi)' },
  { code: 'en', label: 'English' },
  { code: 'bn', label: 'বাংলা (Bengali)' },
  { code: 'ta', label: 'தமிழ் (Tamil)' },
  { code: 'te', label: 'తెలుగు (Telugu)' },
  { code: 'mr', label: 'मराठी (Marathi)' },
  { code: 'kn', label: 'ಕನ್ನಡ (Kannada)' },
];

const DEFAULT_LOCATION = { lat: 13.0827, lng: 80.2707 };

function readFileAsDataUrl(file) {
  return new Promise((resolve) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.readAsDataURL(file);
  });
}

export function ReportPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    disaster_type: 'flood',
    severity_level: 'severe',
    description: '',
    language: 'hi',
    reporter_contact: '',
    affected_population: '',
    emergency_contacts: [{}, {}],
  });
  const [location, setLocation] = useState(null); // {lat,lng} from GPS or drag
  const [gpsState, setGpsState] = useState('idle'); // idle|locating|done|error
  const [photos, setPhotos] = useState([]);
  const [video, setVideo] = useState(null);
  const [translatePreview, setTranslatePreview] = useState('');
  const [translating, setTranslating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [queued, setQueued] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef(null);
  const videoInputRef = useRef(null);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setContact = (idx, field) => (e) =>
    setForm((f) => ({
      ...f,
      emergency_contacts: f.emergency_contacts.map((c, i) => (i === idx ? { ...c, [field]: e.target.value } : c)),
    }));

  const locate = useCallback(() => {
    if (!navigator.geolocation) {
      setGpsState('error');
      return;
    }
    setGpsState('locating');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsState('done');
      },
      () => {
        setGpsState('error');
        setLocation(DEFAULT_LOCATION);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, []);

  useEffect(() => {
    locate();
  }, [locate]);

  const onDragEnd = useCallback((lat, lng) => {
    setLocation({ lat, lng });
    setGpsState('done');
  }, []);

  const onMapClick = useCallback((lat, lng) => {
    setLocation({ lat, lng });
    setGpsState('done');
  }, []);

  const onPickPhotos = async (e) => {
    const files = Array.from(e.target.files || []);
    const rest = 3 - photos.length;
    const next = files.slice(0, Math.max(0, rest));
    const withPreview = await Promise.all(next.map(async (f) => ({ file: f, preview: await readFileAsDataUrl(f) })));
    setPhotos((p) => [...p, ...withPreview].slice(0, 3));
  };

  const onPickVideo = async (e) => {
    const f = e.target.files?.[0];
    if (f) setVideo({ file: f, preview: await readFileAsDataUrl(f) });
  };

  // Optional live translation preview (free endpoint) — the server re-translates on submit.
  const previewTranslate = async () => {
    if (!form.description.trim()) return;
    setTranslating(true);
    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${form.language}&tl=en&dt=t&q=${encodeURIComponent(form.description.slice(0, 2000))}`;
      const res = await fetch(url);
      const data = await res.json();
      setTranslatePreview((data[0] || []).map((s) => s[0]).join(''));
    } catch {
      setTranslatePreview('(Preview unavailable — translation happens on submit.)');
    } finally {
      setTranslating(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!location) return;
    setBusy(true);
    setError('');

    const fd = new FormData();
    fd.append('disaster_type', form.disaster_type);
    fd.append('severity_level', form.severity_level);
    fd.append('lat', String(location.lat));
    fd.append('lng', String(location.lng));
    fd.append('description', form.description);
    fd.append('language', form.language);
    if (form.reporter_contact.trim()) fd.append('reporter_contact', form.reporter_contact.trim());
    if (form.affected_population) fd.append('affected_population', form.affected_population);
    fd.append('session_id', getSessionId());

    const contacts = form.emergency_contacts
      .filter((c) => c.contact_value?.trim())
      .map((c) => ({
        contact_name: c.contact_name?.trim() || 'Emergency contact',
        contact_method: c.contact_method === 'email' ? 'email' : 'phone',
        contact_value: c.contact_value.trim(),
      }));
    fd.append('emergency_contacts', JSON.stringify(contacts));
    photos.forEach((p) => fd.append('photos', p.file));
    if (video) fd.append('video', video.file);

    // Offline replay variant (plain JSON — files only upload live).
    const queuedJson = {
      disaster_type: form.disaster_type,
      severity_level: form.severity_level,
      lat: location.lat,
      lng: location.lng,
      description: form.description,
      language: form.language,
      reporter_contact: form.reporter_contact.trim() || undefined,
      affected_population: form.affected_population || undefined,
      session_id: getSessionId(),
      emergency_contacts: contacts,
      queued_offline: true,
    };

    try {
      const out = await enqueueReport(
        { endpoint: '/api/disasters', json: queuedJson },
        () => fetch('/api/disasters', { method: 'POST', body: fd }).then(async (res) => {
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Failed to submit report');
          return data;
        })
      );
      if (out.ok) {
        navigate(`/track/${out.result.tracking_token}`);
      } else {
        setQueued(true);
        setBusy(false);
      }
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-alert-600 text-xl text-white" aria-hidden>🚨</span>
        <div>
          <h1 className="text-2xl font-bold text-base-900">Report an Emergency</h1>
          <p className="mt-0.5 text-sm text-base-600">
            Fully anonymous — no account, no login. We'll give you a shareable link to track your report live.
          </p>
        </div>
      </div>

      <div className="mt-5">
        <VoiceSosLine />
      </div>

      {queued && (
        <div className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800 ring-1 ring-amber-200">
          <p className="font-semibold">📶 You're offline — your report is queued safely.</p>
          <p className="mt-0.5">
            It will be sent automatically when your connection returns. Your report is stored on this device until then.
          </p>
        </div>
      )}

      <form onSubmit={submit} className="card mt-6 space-y-6 p-5 md:p-6">
        {/* Disaster type */}
        <div>
          <label className="label">What happened?</label>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {DISASTERS.map((d) => (
              <button
                key={d.value}
                type="button"
                onClick={() => setForm((f) => ({ ...f, disaster_type: d.value }))}
                className={`flex flex-col items-center gap-1 rounded-lg border p-3 text-center transition-colors ${
                  form.disaster_type === d.value
                    ? 'border-alert-600 bg-alert-50 text-alert-700'
                    : 'border-base-200 bg-white text-base-600 hover:bg-base-100'
                }`}
              >
                <span className="text-2xl" aria-hidden>{d.icon}</span>
                <span className="text-xs font-semibold">{d.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Severity */}
        <div>
          <label className="label">How bad is it?</label>
          <div className="flex flex-wrap gap-2">
            {SEVERITIES.map((s) => (
              <button
                key={s.value}
                type="button"
                onClick={() => setForm((f) => ({ ...f, severity_level: s.value }))}
                className={`rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors ${
                  form.severity_level === s.value
                    ? 'border-alert-600 bg-alert-600 text-white'
                    : 'border-base-300 bg-white text-base-700 hover:bg-base-100'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {/* Location */}
        <div>
          <label className="label">Location {gpsState === 'locating' && '(locating…)'}</label>
          <div className="overflow-hidden rounded-xl border border-base-200">
            <LeafletMap
              center={location ? [location.lat, location.lng] : DEFAULT_LOCATION}
              draggable={location}
              onDragEnd={onDragEnd}
              onMapClick={onMapClick}
              className="h-64 w-full"
            />
          </div>
          <p className="mt-2 text-xs text-base-500">
            {gpsState === 'done' && location
              ? `📍 ${location.lat.toFixed(5)}, ${location.lng.toFixed(5)} — drag the pin or tap the map to correct.`
              : gpsState === 'error'
                ? 'Could not get GPS automatically. Tap the map to set your location, or try again.'
                : 'Detecting your location…'}
          </p>
          {gpsState === 'error' && (
            <button type="button" onClick={locate} className="btn btn-md btn-outline mt-1">
              Retry GPS
            </button>
          )}
        </div>

        {/* Language + description */}
        <div>
          <label className="label">Your language</label>
          <select className="input" value={form.language} onChange={set('language')}>
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>{l.label}</option>
            ))}
          </select>
          <div className="mt-3">
            <label className="label">What's happening? (write in your language)</label>
            <textarea
              className="input min-h-[110px]"
              placeholder="आप क्या देख रहे हैं? यहाँ लिखें…"
              value={form.description}
              onChange={set('description')}
              required
            />
            <div className="mt-1 flex items-center justify-between gap-2">
              <span className="text-xs text-base-400">Translated to English for responders.</span>
              <button
                type="button"
                onClick={previewTranslate}
                disabled={translating || !form.description.trim()}
                className="btn btn-md btn-outline px-3 py-1 text-xs"
              >
                {translating ? 'Translating…' : 'Preview English'}
              </button>
            </div>
            {translatePreview && (
              <p className="mt-2 rounded-lg bg-base-100 px-3 py-2 text-sm italic text-base-600">"{translatePreview}"</p>
            )}
          </div>
        </div>

        {/* Media uploads */}
        <div>
          <label className="label">Photos or video <span className="font-normal text-base-400">(optional)</span></label>
          <div className="flex flex-wrap gap-2">
            {photos.map((p, i) => (
              <div key={i} className="relative">
                <img src={p.preview} alt="preview" className="h-20 w-20 rounded-lg object-cover" />
                <button
                  type="button"
                  onClick={() => setPhotos((prev) => prev.filter((_, j) => j !== i))}
                  className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-alert-600 text-xs text-white"
                  aria-label="remove"
                >
                  ×
                </button>
              </div>
            ))}
            <button type="button" onClick={() => fileInputRef.current?.click()} className="btn btn-md btn-outline h-20 w-20">
              + Photo
            </button>
            {!video && (
              <button type="button" onClick={() => videoInputRef.current?.click()} className="btn btn-md btn-outline h-20 w-20">
                + Video
              </button>
            )}
            <input ref={fileInputRef} type="file" accept="image/*" multiple hidden onChange={onPickPhotos} />
            <input ref={videoInputRef} type="file" accept="video/mp4,video/webm,video/quicktime" hidden onChange={onPickVideo} />
          </div>
          {video && (
            <div className="mt-2 flex items-center gap-2 text-sm">
              <video src={video.preview} className="h-16 w-24 rounded-lg object-cover" />
              <span className="text-base-600">Short video attached</span>
              <button type="button" onClick={() => setVideo(null)} className="text-sm font-semibold text-alert-600">
                Remove
              </button>
            </div>
          )}
          {photos.length === 3 && <p className="mt-1 text-xs text-base-400">Max 3 photos.</p>}
        </div>

        {/* Optional contact + population */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">
              Email or phone <span className="font-normal text-base-400">(optional — get status updates)</span>
            </label>
            <input className="input" placeholder="you@email.com or +91 …" value={form.reporter_contact} onChange={set('reporter_contact')} />
          </div>
          <div>
            <label className="label">People affected <span className="font-normal text-base-400">(optional)</span></label>
            <input className="input" type="number" min="0" placeholder="e.g. 25" value={form.affected_population} onChange={set('affected_population')} />
          </div>
        </div>

        {/* Emergency contacts */}
        <div>
          <label className="label">Emergency contacts <span className="font-normal text-base-400">(optional — auto-notified as help arrives)</span></label>
          <div className="space-y-3">
            {[0, 1].map((idx) => {
              const c = form.emergency_contacts[idx];
              return (
                <div key={idx} className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <input
                    className="input"
                    placeholder="Contact name"
                    value={c.contact_name || ''}
                    onChange={setContact(idx, 'contact_name')}
                  />
                  <input
                    className="input"
                    placeholder="Email or phone"
                    value={c.contact_value || ''}
                    onChange={setContact(idx, 'contact_value')}
                  />
                  <select className="input" value={c.contact_method || 'phone'} onChange={setContact(idx, 'contact_method')}>
                    <option value="phone">SMS</option>
                    <option value="email">Email</option>
                  </select>
                </div>
              );
            })}
          </div>
        </div>

        {error && <p className="text-sm text-alert-700">{error}</p>}

        <button type="submit" disabled={busy || !location} className="btn btn-lg btn-alert w-full">
          {busy ? 'Submitting…' : 'Report Emergency'}
        </button>
        <p className="text-center text-xs text-base-400">
          No account needed. After submitting, share your tracking link with family or officials.
        </p>
      </form>
    </div>
  );
}