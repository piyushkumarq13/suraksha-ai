import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  startRingTone, stopSpeech, createUtteranceRecorder,
  transcribeUtterance, trySetSinkId, createReplyPlayer,
  hasInterruptWord, stripWakeWords,
} from '../lib/callAudio.js';
import { EnergyVad } from '../lib/vad.js';

// Silence check-in: if the caller hasn't spoken/been spoken to for this long,
// the AI gently asks "are you still there?" (configurable).
const SILENCE_CHECK_MS = 25000;
const MAX_RETRIES = 1;
const RETRY_DELAY_MS = 1500;

function fmt(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

const AVATAR_NAME = 'Suraksha AI';
const AVATAR_ROLE = 'Emergency Dispatcher';

/**
 * Prompt 5 — a realistic phone-call screen for the AI emergency dispatcher.
 * Ringing → auto-answer → continuous hands-free listening (VAD) → barge-in.
 */
export function CallPage() {
  const [phase, setPhase] = useState('idle'); // idle | ringing | connected | ended
  const [callStatus, setCallStatus] = useState('listening'); // listening | aiSpeaking | thinking | reconnecting | checking
  const [userSpeaking, setUserSpeaking] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [muted, setMuted] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [durationSec, setDurationSec] = useState(0);
  const [sessionToken, setSessionToken] = useState(null);
  const [transcript, setTranscript] = useState([]);
  const [dispatch, setDispatch] = useState(null);
  const [showTranscript, setShowTranscript] = useState(false);
  const [micDenied, setMicDenied] = useState(false);
  const [fatalError, setFatalError] = useState('');
  const [textInput, setTextInput] = useState('');
  const [location, setLocation] = useState(null);

  const sessionTokenRef = useRef(null);
  const streamRef = useRef(null);
  const vadRef = useRef(null);
  const recorderRef = useRef(null);
  const aiPlayingRef = useRef(null);
  const lastAssistantIdRef = useRef(null);
  const interruptTargetRef = useRef(null);
  const latestUtteranceRef = useRef('');
  const transcribePromiseRef = useRef(null);
  const seqRef = useRef(0);
  const busyRef = useRef(false);
  const mutedRef = useRef(false);
  const connectedAtRef = useRef(0);
  const elapsedTimerRef = useRef(null);
  const silentWatchRef = useRef(null);
  const lastActivityRef = useRef(Date.now());
  const checkingRef = useRef(false);
  const ringStopRef = useRef(null);
  const speakVolumeRef = useRef(1);
  const levelTimerRef = useRef(null);

  // Mirror phase into a ref so the long-lived VAD/speech callbacks always read
  // the CURRENT phase. The callbacks below are created once (stable) and would
  // otherwise forever see phase='idle' from the render they were born in —
  // which is why continuous listening never fired before.
  const phaseRef = useRef('idle');
  useEffect(() => { phaseRef.current = phase; }, [phase]);

  // Latest-instance refs so stable callbacks can always reach the newest
  // sendTurn / speakLocal / endCall without recreating the closures.
  const sendTurnRef = useRef(null);
  const speakLocalRef = useRef(null);
  const endCallRef = useRef(null);
  const playerRef = useRef(null);
  const abortRef = useRef(null);
  const userSpeakingRef = useRef(false);
  const pendingEndRef = useRef(false);
  const interruptArmedRef = useRef(false); // waiting for a wake word while AI talks
  const wakeFiredRef = useRef(false);       // a wake word interrupted this utterance
  const pendingTurnRef = useRef(null);      // a held utterance answered once the AI is free
  const flushPendingRef = useRef(null);
  const locationPromiseRef = useRef(null);

  // State: caller identity for auto-fill + location status chip.
  const [callerLabel, setCallerLabel] = useState(null);
  const [locPending, setLocPending] = useState(false);

  // Location (best-effort) so dispatch is precise. Also resolves so the call can
  // await it and hand coords to the dispatcher immediately (no 'where are you?').
  useEffect(() => {
    setLocPending(true);
    let cancelled = false;
    locationPromiseRef.current = new Promise((resolve) => {
      if (!navigator.geolocation) { if (!cancelled) { setLocPending(false); } resolve(null); return; }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const ll = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          if (!cancelled) { setLocation(ll); setLocPending(false); }
          resolve(ll);
        },
        () => {
          if (!cancelled) { setLocation(null); setLocPending(false); }
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    });
    return () => { cancelled = true; };
  }, []);

  // Release the mic + timers when the component unmounts (safety net).
  useEffect(() => () => { releaseMic(); cleanupTimers(); }, []);

  const cleanupTimers = () => {
    clearInterval(elapsedTimerRef.current);
    clearInterval(silentWatchRef.current);
    clearInterval(levelTimerRef.current);
    elapsedTimerRef.current = null;
    silentWatchRef.current = null;
    levelTimerRef.current = null;
  };

  const releaseMic = useCallback(() => {
    stopSpeech();
    aiPlayingRef.current?.stop();
    aiPlayingRef.current = null;
    vadRef.current?.stop();
    vadRef.current = null;
    recorderRef.current?.stop();
    recorderRef.current = null;
    const tracks = streamRef.current?.getTracks?.() || [];
    tracks.forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  const pushMsg = (msg) => setTranscript((prev) => [...prev, msg]);

  const activity = () => { lastActivityRef.current = Date.now(); };

  const speakVolume = () => speakVolumeRef.current;

  // Prompt 6 — replies are spoken sentence-by-sentence off a streaming queue.
  const speakLocal = (text) => {
    activity();
    playerRef.current?.enqueue(text);
  };
  speakLocalRef.current = speakLocal;

  const bargeIn = useCallback(() => {
    // AI is mid-reply — stop playback NOW, abort the in-flight stream and drop
    // the rest of the pending sentence queue so listening resumes instantly.
    interruptTargetRef.current = lastAssistantIdRef.current;
    playerRef.current?.clear();
    if (abortRef.current) { abortRef.current.abort(); abortRef.current = null; }
    if (phaseRef.current === 'connected') setCallStatus('listening');
  }, []);

  // Stable callbacks: they read phaseRef so they always see the CURRENT phase
  // even though they were created once when the component mounted.
  const onVadSpeechStart = useCallback(() => {
    if (mutedRef.current || phaseRef.current !== 'connected') return;
    // Capture EVERY utterance the whole call through — even while the AI is
    // thinking or replying. A busy AI holds it as a pending turn and answers
    // once it's free, so nothing the caller says is ever dropped.
    activity();
    setUserSpeaking(true);
    userSpeakingRef.current = true;
    // While the AI is mid-reply we arm a WAKE-WORD-only interrupt: ordinary
    // sounds in an emergency never cut it off — only "listen / hello / suno" …
    // (or the regional equivalents) do, detected live from interim results.
    interruptArmedRef.current = !!playerRef.current?.speaking;
    wakeFiredRef.current = false;
    recorderRef.current?.start();
    let barged = false;
    const maybeBarge = (t) => {
      if (!interruptArmedRef.current || barged) return;
      if (!playerRef.current?.speaking) return;
      if (hasInterruptWord(t)) {
        barged = true;
        wakeFiredRef.current = true;
        interruptArmedRef.current = false;
        bargeIn();
      }
    };
    transcribePromiseRef.current = transcribeUtterance({
      lang: 'en-IN',
      onInterim: maybeBarge,
    }).then(({ transcript: t }) => {
      latestUtteranceRef.current = t || '';
      maybeBarge(t); // in case the wake word only arrived in a final result
    }).catch(() => { latestUtteranceRef.current = ''; });
  }, [bargeIn]);

  const onVadSpeechEnd = useCallback(async () => {
    if (mutedRef.current || phaseRef.current !== 'connected') return;
    setUserSpeaking(false);
    userSpeakingRef.current = false;
    const blob = await recorderRef.current?.stop();
    // Give the single-shot recognizer a beat to finalize its transcript so the
    // text matches the VAD segment we're about to send.
    if (transcribePromiseRef.current) {
      await Promise.race([transcribePromiseRef.current, new Promise((r) => setTimeout(r, 1200))]);
    }
    const raw = latestUtteranceRef.current;
    latestUtteranceRef.current = '';
    transcribePromiseRef.current = null;
    const interruptId = interruptTargetRef.current;
    interruptTargetRef.current = null;
    const wakeFired = wakeFiredRef.current;
    wakeFiredRef.current = false;
    interruptArmedRef.current = false;
    // Strip the wake-word command ("Listen, …") leaving just the message.
    const text = stripWakeWords(raw);

    // Wake word on its own = "please stop talking" — no turn to send.
    if (wakeFired && !(text && text.trim()) && !blob) {
      if (phaseRef.current === 'connected' && !userSpeakingRef.current) setCallStatus('listening');
      return;
    }
    if (!(text && text.trim()) && !blob) return; // silence blip — ignore

    // Fresh state AFTER the awaits, so a busy flag that changed while we were
    // finalizing is captured correctly.
    const busyNow = busyRef.current;
    const aiTalkingNow = !!playerRef.current?.speaking;

    // Wake word already barged: hold the message so it's sent the instant the
    // aborted stream tears down.
    if (wakeFired) {
      pendingTurnRef.current = { text, audio: blob, interruptedMessageId: interruptId || lastAssistantIdRef.current };
      return;
    }

    // The AI is thinking or speaking and this wasn't a wake word: NEVER cut it
    // off, but never drop the caller either — queue it and answer afterwards
    // (flushPending runs the moment the AI becomes free).
    if (busyNow || aiTalkingNow) {
      pendingTurnRef.current = { text, audio: blob, interruptedMessageId: null };
      return;
    }

    // Idle listening — reply right away.
    pendingTurnRef.current = null;
    await sendTurnRef.current?.({ text, audio: blob, interruptedMessageId: interruptId });
  }, []);

  const startMic = useCallback(async () => {
    if (streamRef.current) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      streamRef.current = stream;
      recorderRef.current = createUtteranceRecorder(stream);
      vadRef.current = new EnergyVad({ onSpeechStart: onVadSpeechStart, onSpeechEnd: onVadSpeechEnd });
      await vadRef.current.start(stream);
      // Lightweight mic-level meter for the glow intensity.
      clearInterval(levelTimerRef.current);
      levelTimerRef.current = setInterval(() => {
        setMicLevel(vadRef.current ? Math.min(1, vadRef.current.runningLevel * 60) : 0);
      }, 120);
    } catch {
      setMicDenied(true);
    }
  }, [onVadSpeechStart, onVadSpeechEnd]);

  const sendTurn = useCallback(async ({ text, audio, interruptedMessageId }) => {
    const seq = ++seqRef.current;
    busyRef.current = true;
    activity();
    setCallStatus('thinking');
    const shown = String(text || '').trim() || '🎤 (voice)';
    pushMsg({ id: null, role: 'user', content: shown });

    // Drop any previous in-flight stream + queued speech before this new turn.
    playerRef.current?.clear();
    if (abortRef.current) { abortRef.current.abort(); abortRef.current = null; }

    const body = new FormData();
    if (audio) body.append('audio', audio, 'utterance.webm');
    if (text) body.append('text', text);
    if (interruptedMessageId) body.append('interrupted_message_id', String(interruptedMessageId));
    body.append('session_token', sessionTokenRef.current);

    let res = null;
    let controller = null;
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      if (seq !== seqRef.current) { busyRef.current = false; return; } // superseded
      controller = new AbortController();
      abortRef.current = controller;
      try {
        res = await fetch('/api/public/call/turn/stream', { method: 'POST', body, signal: controller.signal });
        if (!res.ok) {
          const data = await res.json().catch(() => null);
          busyRef.current = false;
          setFatalError((data && data.error) || 'The dispatcher could not reply.');
          return;
        }
        break;
      } catch (err) {
        if (err && err.name === 'AbortError') { busyRef.current = false; flushPendingRef.current?.(); return; } // barge-in
        if (phaseRef.current !== 'connected') { busyRef.current = false; return; }
        setCallStatus('reconnecting');
        await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
        if (attempt === MAX_RETRIES - 1) {
          busyRef.current = false;
          setFatalError('Connection to the dispatcher was lost. Please hang up and call again.');
          return;
        }
      }
    }
    if (seq !== seqRef.current) { busyRef.current = false; return; }
    // Keep the controller alive through the streaming phase so a hang-up (or a
    // barge-in) can abort the in-flight reader mid-stream. Cleared in finally.
    abortRef.current = controller;

    // Stream NDJSON replies — speak each sentence as soon as it arrives.
    const reader = res.body && res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    let replyParts = [];
    let doneInfo = null;
    let sawError = false;

    try {
      while (reader) {
        // Stop the instant the call is hung up or superseded.
        if (seq !== seqRef.current || phaseRef.current !== 'connected') {
          reader.cancel && reader.cancel();
          busyRef.current = false;
          return;
        }
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload) continue;
          let ev;
          try { ev = JSON.parse(payload); } catch { continue; }
          if (ev.type === 'thinking') {
            if (phaseRef.current === 'connected') setCallStatus('thinking');
          } else if (ev.type === 'chunk') {
            if (phaseRef.current !== 'connected') { busyRef.current = false; return; }
            if (phaseRef.current === 'connected') setCallStatus('aiSpeaking');
            replyParts.push(ev.text);
            playerRef.current?.enqueue(ev.text);
          } else if (ev.type === 'event') {
            pushMsg({ id: null, role: 'system', content: ev.chip });
          } else if (ev.type === 'done') {
            doneInfo = ev;
          } else if (ev.type === 'error') {
            sawError = true;
            setFatalError(ev.error || 'The dispatcher could not reply.');
          }
        }
      }
    } catch (err) {
      if (err && err.name === 'AbortError') { busyRef.current = false; flushPendingRef.current?.(); return; } // barge-in mid-toggle
      // Other read errors: keep the partial reply we already have.
    } finally {
      if (seq === seqRef.current) busyRef.current = false;
      if (abortRef.current === controller) abortRef.current = null;
    }
    if (seq !== seqRef.current) return;
    if (phaseRef.current !== 'connected') return;
    if (sawError) return;

    activity();
    const fullReply = replyParts.join(' ').trim();
    const msgId = (doneInfo && doneInfo.message_id) || null;
    if (fullReply) pushMsg({ id: msgId, role: 'assistant', content: fullReply });
    else if (doneInfo && doneInfo.reply) pushMsg({ id: msgId, role: 'assistant', content: doneInfo.reply });
    if (msgId) lastAssistantIdRef.current = msgId;

    if (doneInfo && doneInfo.ended) {
      pendingEndRef.current = true;
      setDispatch({
        finished: true,
        ended: true,
        post_id: doneInfo.post_id || null,
        tracking_token: doneInfo.tracking_token || null,
        tracking_url: doneInfo.tracking_url || null,
      });
      // Let the remaining queued sentences finish, then end the call.
      playerRef.current?.enqueue((doneInfo.reply || '').replace(fullReply, '').trim());
      return;
    }
  }, []);
  sendTurnRef.current = sendTurn;

  // Send any held utterance once the AI is no longer busy AND has stopped
  // speaking. Called from the places where "busy" drops to false, and from the
  // reply player's idle event, so nothing the caller said is ever dropped.
  const flushPending = useCallback(() => {
    const p = pendingTurnRef.current;
    if (!p) return;
    if (playerRef.current?.speaking) return; // let the AI finish; idle retries
    pendingTurnRef.current = null;
    if (phaseRef.current !== 'connected') return;
    sendTurnRef.current?.(p);
  }, []);
  flushPendingRef.current = flushPending;

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    mutedRef.current = next;
    setUserSpeaking(false);
    if (next) {
      // Pause listening entirely — nothing is captured while muted.
      vadRef.current?.stop();
      vadRef.current = null;
      recorderRef.current?.stop();
      recorderRef.current = null;
    } else if (streamRef.current && phaseRef.current === 'connected') {
      recorderRef.current = createUtteranceRecorder(streamRef.current);
      vadRef.current = new EnergyVad({ onSpeechStart: onVadSpeechStart, onSpeechEnd: onVadSpeechEnd });
      vadRef.current.start(streamRef.current);
    }
  };

  const toggleSpeaker = async () => {
    const next = !speakerOn;
    setSpeakerOn(next);
    speakVolumeRef.current = next ? 1 : 0.75;
    // Where the browser exposes output-device selection we ask for the default
    // speaker; on browsers without setSinkId (and for SpeechSynthesis, which
    // has no output-device API at all) this is a documented no-op with a
    // subtle volume fallback above.
    if (!next) {
      const el = document.getElementById('call-speaker-probe');
      await trySetSinkId(el, 'communications');
    }
  };

  const endCall = useCallback(async (reason) => {
    setUserSpeaking(false);
    userSpeakingRef.current = false;
    pendingEndRef.current = false;
    pendingTurnRef.current = null;
    seqRef.current++; // invalidate any in-flight stream/turn so it stops instantly
    playerRef.current?.clear();
    stopSpeech();
    if (abortRef.current) { abortRef.current.abort(); abortRef.current = null; }
    releaseMic();
    cleanupTimers();
    setPhase('ended');
    if (sessionTokenRef.current && reason !== 'dispatch' && phaseRef.current === 'connected') {
      try {
        await fetch('/api/public/call/end', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ session_token: sessionTokenRef.current }),
        });
      } catch { /* best effort */ }
    }
  }, [releaseMic]);
  endCallRef.current = endCall;

  const beginCall = useCallback(async () => {
    setFatalError('');
    setDispatch(null);
    setMicDenied(false);
    setTranscript([]);
    setDurationSec(0);
    pendingTurnRef.current = null;
    setPhase('ringing');
    ringStopRef.current = startRingTone(2200);

    // Prefill caller identity from the optional citizen login (best-effort,
    // never blocks the call). Lets the report carry the caller's details without
    // asking them before help.
    let caller = null;
    try {
      const saved = JSON.parse(localStorage.getItem('suraksha_citizen') || 'null');
      if (saved && saved.token) {
        const meRes = await fetch('/api/auth/citizen/me', {
          headers: { Authorization: `Bearer ${saved.token}` },
        });
        if (meRes.ok) {
          const me = await meRes.json();
          if (me.name || me.email) {
            caller = { citizenId: saved.citizenId || null, name: me.name || '', contact: me.email || '' };
            setCallerLabel(me.name || me.email);
          }
        }
      }
    } catch { /* stay fully anonymous */ }

    // Hand already-known coordinates to the dispatcher right away so it never
    // has to ask "where are you?" If geolocation is still pending, wait briefly.
    let lat = location?.lat ?? null;
    let lng = location?.lng ?? null;
    if (lat == null && locationPromiseRef.current) {
      const resolved = await Promise.race([
        locationPromiseRef.current,
        new Promise((r) => setTimeout(() => r(null), 8000)),
      ]);
      if (resolved) { lat = resolved.lat; lng = resolved.lng; }
    }

    // Start the session while the line "rings".
    let data = null;
    try {
      const res = await fetch('/api/public/call/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language: 'en', lat, lng, caller }),
      });
      data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not reach the dispatcher');
    } catch (err) {
      ringStopRef.current?.();
      setFatalError(err.message || 'Could not start the call');
      setPhase('idle');
      return;
    }

    // ~2s of ringing before the AI "picks up".
    await new Promise((r) => setTimeout(r, 2000));
    if (ringStopRef.current) { ringStopRef.current(); ringStopRef.current = null; }

    sessionTokenRef.current = data.session_token;
    setSessionToken(data.session_token);
    lastAssistantIdRef.current = data.message_id || null;
    pushMsg({ id: data.message_id || null, role: 'assistant', content: data.reply });

    setPhase('connected');
    connectedAtRef.current = Date.now();
    lastActivityRef.current = Date.now();
    setDurationSec(0);
    clearInterval(elapsedTimerRef.current);
    elapsedTimerRef.current = setInterval(() => {
      setDurationSec(Math.floor((Date.now() - connectedAtRef.current) / 1000));
    }, 1000);

    // Queue-based reply player: sentences play back to back; idle means the
    // whole reply finished so we can hand the line back to listening.
    playerRef.current = createReplyPlayer({
      lang: 'en-IN',
      onStart: () => { if (phaseRef.current === 'connected') setCallStatus('aiSpeaking'); },
      onIdle: () => {
        if (pendingEndRef.current) { pendingEndRef.current = false; endCallRef.current('dispatch'); return; }
        if (phaseRef.current === 'connected' && !userSpeakingRef.current && !mutedRef.current) setCallStatus('listening');
        if (!userSpeakingRef.current) flushPendingRef.current?.();
      },
    });

    // The dispatcher answers instantly — greet the caller. Mic setup runs in
    // parallel so the greeting is never blocked by a slow permission prompt.
    speakLocalRef.current(data.reply);
    startMic();

    // Silence watchdog: gentle check-in after a long quiet stretch.
    clearInterval(silentWatchRef.current);
    silentWatchRef.current = setInterval(() => {
      if (phaseRef.current !== 'connected') return;
      if (mutedRef.current || checkingRef.current) return;
      const idleMs = Date.now() - lastActivityRef.current;
      if (idleMs > SILENCE_CHECK_MS) {
        checkingRef.current = true;
        speakLocalRef.current("Are you still there? I'm here and ready to help — take your time.");
        checkingRef.current = false;
      }
    }, 2000);
  }, [location, startMic, endCallRef]);

  const submitText = () => {
    const t = textInput.trim();
    setTextInput('');
    if (!t || busyRef.current || phaseRef.current !== 'connected') return;
    if (playerRef.current?.speaking) playerRef.current.clear();
    if (abortRef.current) { abortRef.current.abort(); abortRef.current = null; }
    if (lastAssistantIdRef.current) interruptTargetRef.current = lastAssistantIdRef.current;
    sendTurnRef.current({ text: t, audio: null, interruptedMessageId: interruptTargetRef.current });
    interruptTargetRef.current = null;
  };

  // ---- Rendering -----------------------------------------------------------

  if (phase === 'idle') {
    return (
      <div className="mx-auto max-w-md px-4 py-12 text-center">
        <div className="mx-auto grid h-24 w-24 place-items-center rounded-full bg-base-900 text-4xl shadow-lg">🎧</div>
        <h1 className="mt-5 text-2xl font-bold text-base-900">AI Emergency Voice Call</h1>
        <p className="mt-2 text-sm text-base-600">
          Speak naturally — no buttons to hold. Suraksha AI listens, understands, confirms the emergency with you, then dispatches help.
        </p>
        <button onClick={beginCall} className="btn btn-lg btn-primary mt-6 w-full">
          📞 Call {AVATAR_NAME}
        </button>
        {fatalError && (
          <p className="mt-4 rounded-lg bg-alert-50 px-3 py-2 text-sm text-alert-700 ring-1 ring-alert-200" role="alert">
            {fatalError}
          </p>
        )}
        <div className="mt-6 rounded-xl bg-primary-50 px-4 py-3 text-left text-xs text-primary-800 ring-1 ring-primary-200">
          🤖 <strong>You're speaking with an AI assistant</strong>, not a human dispatcher. It asks one short question
          at a time and only dispatches rescue teams after you confirm the emergency. For life-threatening cases also call 112.
        </div>
        <p className="mt-4 text-xs text-base-400">
          No account, no login — fully anonymous.
        </p>
      </div>
    );
  }

  if (phase === 'ended') {
    return (
      <div className="mx-auto max-w-md px-4 py-12 text-center">
        <div className="mx-auto grid h-24 w-24 place-items-center rounded-full bg-base-200 text-4xl">📵</div>
        <h1 className="mt-5 text-2xl font-bold text-base-900">Call ended</h1>
        <p className="mt-2 text-sm text-base-600">Duration {fmt(durationSec)}</p>

        {dispatch ? (
          <div className="mt-6 rounded-2xl bg-safe-50 p-5 ring-1 ring-safe-200">
            <div className="flex items-center gap-2 text-safe-700">
              <span className="text-2xl" aria-hidden>🚨</span>
              <h2 className="text-lg font-bold">Help is on the way</h2>
            </div>
            <p className="mt-1 text-sm text-safe-800">Rescue teams were dispatched during this call. Follow live progress:</p>
            <Link to={`/track/${dispatch.tracking_token}`} className="btn btn-md btn-primary mt-4 w-full">
              View live tracking →
            </Link>
            <p className="mt-3 text-xs text-safe-700">Tracking: {dispatch.tracking_token}</p>
          </div>
        ) : (
          <p className="mt-6 text-sm text-base-500">
            No emergency was dispatched during this call. If you need help, raise a Quick SOS.
          </p>
        )}

        <div className="mt-8 flex justify-center gap-3">
          <button onClick={beginCall} className="btn btn-md btn-primary">Call again</button>
          <Link to="/report" className="btn btn-md btn-alert">Quick SOS</Link>
        </div>
      </div>
    );
  }

  // ringing | connected — the phone-style screen.
  const isRinging = phase === 'ringing';
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-between px-4 pb-8 pt-10">
      {/* AI disclosure stays visible throughout — safety/trust requirement. */}
      <div className="mb-2 flex items-start gap-2 rounded-xl bg-primary-50 px-3 py-2 text-xs text-primary-800 ring-1 ring-primary-200">
        <span aria-hidden>🤖</span>
        <p>
          You're speaking with an <strong>AI assistant</strong>, not a human dispatcher. For life-threatening cases
          also call 112.
        </p>
      </div>

      {/* Avatar + status */}
      <div className="flex flex-col items-center text-center">
        <div className="relative">
          {isRinging ? (
            <>
              <span className="call-ring call-ring-1" />
              <span className="call-ring call-ring-2" />
              <span className="call-ring call-ring-3" />
            </>
          ) : (
            callStatus === 'aiSpeaking' && <span className="call-ai-wave" />
          )}
          <div
            className={`relative z-10 grid h-32 w-32 place-items-center rounded-full text-5xl shadow-xl transition-shadow ${
              isRinging ? 'bg-base-900' : callStatus === 'aiSpeaking' ? 'bg-primary-600' : 'bg-base-900'
            }`}
          >
            <span className={isRinging ? 'animate-pulse' : ''}>🎧</span>
          </div>
          {!isRinging && userSpeaking && (
            <span className="call-mic-glow" />
          )}
        </div>

        <h2 className="mt-5 text-xl font-bold text-base-900">{AVATAR_NAME}</h2>
        <p className="text-sm text-base-500">{AVATAR_ROLE}</p>

        {isRinging ? (
          <p className="mt-3 text-base-500">Calling {AVATAR_NAME} Emergency…</p>
        ) : (
          <p className="mt-3 text-sm font-medium text-base-700">
            <StatusLine status={callStatus} />
          </p>
        )}

        {!isRinging && (
          <p className="mt-1 font-mono text-lg tabular-nums text-base-900">{fmt(durationSec)}</p>
        )}

        {!isRinging && (
          <p className="mt-1 flex items-center gap-1 text-xs text-base-400">
            {location
              ? '📍 Location shared automatically'
              : locPending
                ? '📍 Locating…'
                : '📍 Location unavailable — the AI will ask you'}
          </p>
        )}

        {!isRinging && callerLabel && (
          <p className="mt-1 text-xs font-medium text-primary-700">👤 {callerLabel}</p>
        )}

        {!isRinging && micDenied && (
          <div className="mt-4 w-full rounded-xl bg-alert-50 px-4 py-3 text-sm text-alert-700 ring-1 ring-alert-200">
            🎙️ Microphone access was denied, so I can't hear you. Use the <strong>Quick SOS</strong> button below or{' '}
            <Link to="/report" className="font-semibold underline">report online</Link>.
            <button onClick={startMic} className="btn btn-sm btn-outline mt-2 w-full">Retry microphone</button>
          </div>
        )}
      </div>

      {/* Thinking dots / mic meter helpers */}
      {!isRinging && !micDenied && (
        <div className="mt-3 h-3 text-center">
          {callStatus === 'thinking' && (
            <span className="think-dots"><span /><span /><span /></span>
          )}
          {callStatus === 'reconnecting' && <span className="text-xs text-amber-600">Reconnecting…</span>}
          {userSpeaking && !muted && (
            <span className="inline-block h-2 w-2 rounded-full bg-primary-600" style={{ opacity: 0.4 + micLevel * 0.6 }} />
          )}
        </div>
      )}

      {/* Text fallback (mic denied / accessibility) */}
      {!isRinging && micDenied && phase === 'connected' && (
        <div className="mt-4 flex w-full gap-2">
          <input
            value={textInput}
            onChange={(e) => setTextInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') submitText(); }}
            placeholder="Type your message…"
            className="input input-md input-bordered flex-1"
          />
          <button onClick={submitText} className="btn btn-md btn-primary">Send</button>
        </div>
      )}

      {/* Bottom control row */}
      <div className="mt-8 flex w-full items-center justify-around">
        <ControlBtn label="Mute" active={muted} onClick={toggleMute}>
          {muted ? '🔇' : '🎙️'}
        </ControlBtn>

        <ControlBtn label="Speaker" active={speakerOn} onClick={toggleSpeaker}>
          {speakerOn ? '🔊' : '🔈'}
        </ControlBtn>

        <button
          onClick={() => endCall('user')}
          className="grid h-16 w-16 place-items-center rounded-full bg-alert-600 text-white shadow-lg shadow-alert-600/40 transition-transform hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-alert-600 focus-visible:ring-offset-2"
          aria-label="Hang up"
        >
          <span className="text-2xl">📞</span>
        </button>
      </div>

      {/* Transcript toggle */}
      {phase === 'connected' && (
        <button onClick={() => setShowTranscript((s) => !s)} className="mt-6 text-xs font-medium text-primary-600 hover:underline">
          {showTranscript ? 'Hide transcript ▲' : 'Show transcript ▼'}
        </button>
      )}
      {showTranscript && phase === 'connected' && (
        <div className="mt-3 max-h-44 w-full space-y-2 overflow-y-auto rounded-xl bg-white p-3 ring-1 ring-base-200">
          {transcript.map((m, i) => (
            m.role === 'system' ? (
              <div key={i} className="flex items-center gap-1.5 rounded-lg bg-teal-50 px-2 py-1.5 text-xs font-medium text-teal-800 ring-1 ring-teal-200">
                <span aria-hidden>⚙️</span>
                {m.content}
              </div>
            ) : (
            <div key={i} className="text-xs">
              <span className="font-semibold uppercase text-base-400">{m.role === 'user' ? 'You' : 'AI'}</span>{' '}
              <span className={m.role === 'user' ? 'text-base-800' : 'text-base-600'}>{m.content}</span>
              {m.role === 'assistant' && m.was_interrupted && (
                <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] font-semibold text-amber-700">interrupted</span>
              )}
            </div>
            )
          ))}
        </div>
      )}

      {/* Hidden audio element used only for output-device probing (setSinkId). */}
      <audio id="call-speaker-probe" hidden />
    </div>
  );
}

function StatusLine({ status }) {
  switch (status) {
    case 'aiSpeaking': return <span className="text-primary-700">Speaking…</span>;
    case 'thinking': return <span className="text-base-500">Thinking…</span>;
    case 'reconnecting': return <span className="text-amber-600">Reconnecting…</span>;
    case 'checking': return <span className="text-base-500">Checking in…</span>;
    default: return <span className="text-base-500">Listening… speak anytime</span>;
  }
}

function ControlBtn({ label, active, onClick, children }) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-col items-center gap-1 text-xs font-medium ${active ? 'text-primary-700' : 'text-base-500'}`}
    >
      <span className={`grid h-14 w-14 place-items-center rounded-full text-2xl transition-colors ${
        active ? 'bg-primary-100 ring-1 ring-primary-300' : 'bg-base-200'
      }`}>
        {children}
      </span>
      {label}
    </button>
  );
}
