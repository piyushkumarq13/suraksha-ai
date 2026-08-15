import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { enqueueReport } from '../lib/offline.js';
import { getSessionId } from '../lib/session.js';

const QUICK_TYPES = [
  { value: 'flood', icon: '🌊', label: 'Flood' },
  { value: 'fire', icon: '🔥', label: 'Fire' },
  { value: 'earthquake', icon: '🏚️', label: 'Earthquake' },
  { value: 'other', icon: '⚠️', label: 'Other' },
];

const DEFAULT_LOCATION = { lat: 13.0827, lng: 80.2707 };
const DEFAULT_CITY = 'Chennai (default)';

function isValidLat(v) { const n = Number(v); return Number.isFinite(n) && Math.abs(n) <= 90; }
function isValidLng(v) { const n = Number(v); return Number.isFinite(n) && Math.abs(n) <= 180; }

/**
 * One-tap Quick SOS — GPS automatic, one tap on "what's happening", submits
 * in under 10 seconds. Fully anonymous.
 *
 * If GPS is denied/unavailable the user is asked to enter an approximate
 * location manually — we never silently report a made-up coordinate.
 */
export function QuickSosModal({ open, onClose }) {
  const navigate = useNavigate();
  const [location, setLocation] = useState(null);
  const [step, setStep] = useState('locating'); // locating|manual|type|submitting
  const [type, setType] = useState('flood');
  const [photo, setPhoto] = useState(null);
  const [error, setError] = useState('');
  const [queued, setQueued] = useState(false);
  const [geoNote, setGeoNote] = useState('');
  const [manualLat, setManualLat] = useState('');
  const [manualLng, setManualLng] = useState('');
  const [areaName, setAreaName] = useState('');
  const cameraRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setStep('locating');
    setPhoto(null);
    setType('flood');
    setError('');
    setQueued(false);
    setGeoNote('');
    setManualLat('');
    setManualLng('');
    setAreaName('');
    setLocation(null);
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          setStep('type');
        },
        (err) => {
          const reasons = {
            1: 'you turned off location access for this site',
            2: 'your location could not be determined',
            3: 'location lookup timed out',
          };
          setGeoNote(reasons[err.code] || 'location is unavailable');
          setStep('manual');
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    } else {
      setGeoNote('this browser has no geolocation support');
      setStep('manual');
    }
  }, [open]);

  if (!open) return null;

  const onCamera = async (e) => {
    const f = e.target.files?.[0];
    if (f) setPhoto({ file: f, preview: URL.createObjectURL(f) });
  };

  const tryLocateAgain = () => {
    setError('');
    setStep('locating');
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          setStep('type');
        },
        () => {
          setGeoNote('location is still unavailable — please enter it manually');
          setStep('manual');
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    } else {
      setGeoNote('this browser has no geolocation support');
      setStep('manual');
    }
  };

  const proceedWithManual = () => {
    if (!isValidLat(manualLat) || !isValidLng(manualLng)) {
      setError('Please enter a valid latitude (−90 to 90) and longitude (−180 to 180).');
      return;
    }
    setError('');
    setLocation({ lat: Number(manualLat), lng: Number(manualLng) });
    setStep('type');
  };

  const proceedWithDefault = () => {
    setError('');
    setLocation(DEFAULT_LOCATION);
    setStep('type');
  };

  const submitSos = async () => {
    if (!location) return;
    setStep('submitting');
    setError('');
    const description = areaName.trim() ? `Emergency SOS near ${areaName.trim()}` : 'Emergency SOS';
    const fd = new FormData();
    fd.append('disaster_type', type);
    fd.append('lat', String(location.lat));
    fd.append('lng', String(location.lng));
    fd.append('description', description);
    fd.append('language', 'en');
    fd.append('is_quick_sos', 'true');
    fd.append('session_id', getSessionId());
    if (photo) fd.append('photos', photo.file);
    const queuedJson = {
      disaster_type: type,
      lat: location.lat,
      lng: location.lng,
      description,
      language: 'en',
      is_quick_sos: 'true',
      session_id: getSessionId(),
      queued_offline: true,
    };
    try {
      const out = await enqueueReport(
        { endpoint: '/api/disasters', json: queuedJson },
        () => fetch('/api/disasters', { method: 'POST', body: fd }).then(async (res) => {
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Failed to send SOS');
          return data;
        })
      );
      if (out.ok) {
        navigate(`/track/${out.result.tracking_token}`);
      } else {
        setQueued(true);
        setStep('type');
      }
    } catch (err) {
      setError(`${err.message || 'Something went wrong'}. Please try again.`);
      setStep('type');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-base-950/70 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-xl font-bold text-alert-600">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-alert-600 text-white">SOS</span>
            Quick SOS
          </h2>
          <button onClick={onClose} className="text-2xl leading-none text-base-400 hover:text-base-800" aria-label="close">×</button>
        </div>

        {step === 'locating' && (
          <p className="mt-6 rounded-lg bg-base-100 p-4 text-sm text-base-700">
            Locating you… <span className="mx-1 inline-block animate-pulse">🗺️</span> no need to type.
          </p>
        )}

        {step === 'manual' && (
          <div className="mt-6 space-y-4">
            <div className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-amber-200">
              <span aria-hidden>⚠️</span>
              <p>
                We couldn't use GPS because {geoNote}. Your SOS needs a location — please
                enter an approximate one below.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm">
                <span className="mb-1 block font-semibold text-base-700">Latitude</span>
                <input
                  type="number" step="any" value={manualLat} onChange={(e) => setManualLat(e.target.value)}
                  placeholder="13.0827" className="input input-md input-bordered w-full"
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-semibold text-base-700">Longitude</span>
                <input
                  type="number" step="any" value={manualLng} onChange={(e) => setManualLng(e.target.value)}
                  placeholder="80.2707" className="input input-md input-bordered w-full"
                />
              </label>
            </div>
            <label className="block text-sm">
              <span className="mb-1 block font-semibold text-base-700">Area name (optional)</span>
              <input
                type="text" value={areaName} onChange={(e) => setAreaName(e.target.value)}
                placeholder="e.g. T. Nagar, Chennai" className="input input-md input-bordered w-full"
              />
            </label>
            {error && (
              <p className="rounded-lg bg-alert-50 px-3 py-2 text-sm font-medium text-alert-700 ring-1 ring-alert-200" role="alert">
                {error}
              </p>
            )}
            <div className="flex gap-2">
              <button type="button" onClick={proceedWithManual} className="btn btn-md btn-alert flex-1">Use these coordinates</button>
              <button type="button" onClick={proceedWithDefault} className="btn btn-md btn-outline flex-1">Use {DEFAULT_CITY}</button>
            </div>
            <button type="button" onClick={tryLocateAgain} className="w-full text-center text-xs font-medium text-primary-600 hover:underline">
              ↻ Try GPS again
            </button>
          </div>
        )}

        {(step === 'type' || step === 'submitting') && (
          <>
            <p className="mt-4 text-sm text-base-600">
              Located at <span className="font-medium">{location?.lat?.toFixed(5)}, {location?.lng?.toFixed(5)}</span>. Just tell us what's happening:
            </p>

            <div className="mt-3 grid grid-cols-2 gap-2">
              {QUICK_TYPES.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setType(t.value)}
                  className={`flex flex-col items-center gap-1 rounded-xl border p-4 transition-colors ${
                    type === t.value ? 'border-alert-600 bg-alert-50 text-alert-700' : 'border-base-200 bg-white text-base-700 hover:bg-base-100'
                  }`}
                >
                  <span className="text-3xl" aria-hidden>{t.icon}</span>
                  <span className="text-sm font-semibold">{t.label}</span>
                </button>
              ))}
            </div>

            <div className="mt-4">
              {photo ? (
                <div className="flex items-center gap-2">
                  <img src={photo.preview} alt="sos" className="h-14 w-14 rounded-lg object-cover" />
                  <button type="button" onClick={() => setPhoto(null)} className="text-sm font-semibold text-alert-600">Remove photo</button>
                </div>
              ) : (
                <button type="button" onClick={() => cameraRef.current?.click()} className="btn btn-md btn-outline w-full">
                  📷 Add a photo (optional)
                </button>
              )}
              <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={onCamera} />
            </div>

            {error && (
              <p className="mt-3 rounded-lg bg-alert-50 px-3 py-2 text-sm font-medium text-alert-700 ring-1 ring-alert-200" role="alert">
                {error}
              </p>
            )}

            {queued && (
              <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-amber-200">
                📶 You're offline — SOS queued and will send when you reconnect.
              </p>
            )}

            <button
              onClick={submitSos}
              type="button"
              disabled={step === 'submitting'}
              className="btn btn-lg btn-alert mt-5 w-full"
            >
              {step === 'submitting' ? 'Sending SOS…' : 'Send SOS'}
            </button>
            <p className="mt-2 text-center text-xs text-base-400">
              Sends your location + type instantly to nearby rescue teams.
            </p>
          </>
        )}
      </div>
    </div>
  );
}

/** Floating, always-visible Quick SOS button for the citizen shell. */
export function QuickSosFloatingButton({ onClick }) {
  return (
    <button
      onClick={onClick}
      className="fixed bottom-6 right-6 z-40 flex items-center gap-2 rounded-full bg-alert-600 px-5 py-3 font-bold text-white shadow-lg shadow-alert-600/40 transition-transform hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-alert-600 focus-visible:ring-offset-2"
      aria-label="Quick SOS"
    >
      <span className="grid h-6 w-6 place-items-center rounded-full bg-white text-sm text-alert-600">SOS</span>
      Quick SOS
    </button>
  );
}
