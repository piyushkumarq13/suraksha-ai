import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { transcribe, speechSupported } from '../lib/voice.js';
import { enqueueReport } from '../lib/offline.js';
import { getSessionId } from '../lib/session.js';

const VOICE_LANGS = [
  { code: 'hi-IN', label: 'हिन्दी' },
  { code: 'en-IN', label: 'English' },
  { code: 'bn-IN', label: 'বাংলা' },
  { code: 'ta-IN', label: 'தமிழ்' },
  { code: 'te-IN', label: 'తెలుగు' },
  { code: 'mr-IN', label: 'मराठी' },
  { code: 'kn-IN', label: 'ಕನ್ನಡ' },
];

const DEFAULT_LOCATION = { lat: 13.0827, lng: 80.2707 };

/**
 * Voice SOS "hotline" — speak in your language, we transcribe it live, extract
 * the emergency and dispatch it. Works offline too: if the network is down the
 * report is queued locally and replayed when you're back online.
 */
export function VoiceSosLine() {
  const navigate = useNavigate();
  const [lang, setLang] = useState('hi-IN');
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [final, setFinal] = useState('');
  const [location, setLocation] = useState(DEFAULT_LOCATION);
  const [gpsState, setGpsState] = useState('idle');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null); // { queued, tracking_token, queued_id }
  const [error, setError] = useState('');
  const micRef = useRef(null);

  const supported = speechSupported();

  useEffect(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsState('done');
      },
      () => setGpsState('error'),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }, []);

  const startListening = async () => {
    setError('');
    setFinal('');
    setInterim('');
    setListening(true);
    try {
      const { transcript } = await transcribe({
        lang,
        onInterim: setInterim,
        timeoutMs: 25000,
      });
      setFinal(transcript);
    } catch (err) {
      setError(err.message);
    } finally {
      setListening(false);
    }
  };

  const submitVoice = async () => {
    const transcript = final || interim;
    if (!transcript.trim()) {
      setError('Nothing captured yet — tap the mic and speak.');
      return;
    }
    setBusy(true);
    setError('');

    const payload = {
      transcript: transcript.trim(),
      language: lang.split('-')[0],
      lat: location.lat,
      lng: location.lng,
      session_id: getSessionId(),
    };

    const out = await enqueueReport(
      { endpoint: '/api/disasters/voice', json: payload },
      () =>
        fetch('/api/disasters/voice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }).then(async (res) => {
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Voice SOS failed');
          return data;
        })
    );

    setBusy(false);
    if (out.ok) {
      setResult({ queued: false, tracking_token: out.result.tracking_token });
      navigate(`/track/${out.result.tracking_token}`);
    } else {
      setResult({ queued: true, queued_id: out.result?.queued_id });
    }
  };

  const reset = () => {
    setResult(null);
    setFinal('');
    setInterim('');
    setError('');
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-teal-200 bg-gradient-to-br from-teal-50 to-white shadow-sm">
      <div className="flex items-center justify-between gap-3 px-5 pt-4">
        <div>
          <h2 className="flex items-center gap-2 font-bold text-base-900">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-teal-600 text-white">🎙️</span>
            Voice SOS Hotline
          </h2>
          <p className="mt-1 text-xs text-base-500">
            Speak in your own language — we transcribe, understand and dispatch instantly. Works offline (queued).
          </p>
        </div>
        <select
          className="input w-auto px-2 py-1 text-xs"
          value={lang}
          onChange={(e) => setLang(e.target.value)}
          disabled={listening}
        >
          {VOICE_LANGS.map((l) => (
            <option key={l.code} value={l.code}>{l.label}</option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-3 px-5 py-4">
        {result ? (
          <div className="w-full rounded-xl bg-safe-100 p-4 text-sm text-safe-800">
            <p className="font-semibold">
              {result.queued ? '📶 You are offline — SOS queued safely.' : '✅ SOS sent to nearby responders!'}
            </p>
            {result.queued ? (
              <p className="mt-1">
                We saved it locally ({result.queued_id}). It will send automatically the moment you're back online. You can
                keep browsing — nothing is lost.
              </p>
            ) : (
              <p className="mt-1">Follow your rescue live on the tracking page.</p>
            )}
            <button onClick={reset} className="mt-2 text-xs font-semibold text-safe-700 underline">
              Make another SOS
            </button>
          </div>
        ) : (
          <>
            <div className="flex-1">
              {listening && (
                <p className="flex items-center gap-2 text-sm text-alert-700">
                  <span className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-alert-600" />
                  Listening… speak now ({lang})
                </p>
              )}
              <p className="min-h-[44px] rounded-lg bg-white px-3 py-2 text-sm text-base-700 ring-1 ring-base-200">
                {interim || final || (
                  <span className="text-base-400">
                    {supported ? 'Tap the mic and describe the emergency…' : 'Speech input not supported here — type below.'}
                  </span>
                )}
              </p>
              {!supported && (
                <textarea
                  className="input mt-2 min-h-[64px]"
                  placeholder="Describe what's happening in your language, e.g. बाढ़ आ गई है, मदद करें…"
                  value={final}
                  onChange={(e) => setFinal(e.target.value)}
                />
              )}
            </div>

            <div className="flex shrink-0 flex-col items-center gap-1.5">
              <button
                type="button"
                onClick={listening ? () => micRef.current?.stop?.() : startListening}
                disabled={!supported}
                className={`grid h-14 w-14 place-items-center rounded-full text-2xl shadow-lg transition-all ${
                  listening
                    ? 'animate-pulse bg-alert-600 text-white'
                    : 'bg-teal-600 text-white hover:scale-105'
                } ${!supported ? 'opacity-40' : ''}`}
                aria-label="Start voice SOS"
                ref={micRef}
              >
                🎤
              </button>
              <span className="text-[10px] font-medium text-base-400">
                {gpsState === 'done' ? '📍 GPS ready' : gpsState === 'error' ? '📍 default area' : '📍 locating…'}
              </span>
            </div>
          </>
        )}

        {!result && (final || interim) && (
          <div className="flex w-full items-center justify-between gap-3">
            <button type="button" onClick={submitVoice} disabled={busy} className="btn btn-lg btn-alert flex-1">
              {busy ? 'Sending…' : 'Send Voice SOS'}
            </button>
            <button type="button" onClick={reset} className="text-sm font-medium text-base-400 hover:text-base-700">
              Clear
            </button>
          </div>
        )}
      </div>

      {error && <p className="px-5 pb-3 text-sm text-alert-700">{error}</p>}
    </div>
  );
}
