/**
 * Audio primitives for the AI call screen (Prompt 5).
 *
 * Everything here is zero-dependency and browser-native:
 *  - Royalty-free ring tone generated live with the Web Audio API (a couple of
 *    short sine bursts looped) — no copyrighted audio files anywhere.
 *  - Reply playback through the SpeechSynthesis API (the platform already uses
 *    this for AI replies; a Groq-TTS audio drop-in can replace it later).
 *  - Per-utterance audio capture with MediaRecorder, aligned to VAD boundaries.
 *  - Per-utterance transcription with the Web Speech API (single-shot per
 *    utterance so the transcript matches the VAD segment being sent).
 */

export function speechSupported() {
  return typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

/**
 * Start a phone-style ring tone (~2s) with the Web Audio API. Uses a dual-tone
 * (440 Hz + 480 Hz) "ring" burst in a realistic cadence: 0.5 s ring, 0.2 s
 * pause, 0.5 s ring, then a long pause before repeating — the standard
 * "ringback" rhythm you hear when calling a landline. Returns a stop() handle.
 */
export function startRingTone(durationMs = 2000) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  const master = ctx.createGain();
  master.gain.value = 0.18;
  master.connect(ctx.destination);

  const ring = (startAt, lengthMs = 500) => {
    const t0 = ctx.currentTime + startAt / 1000;
    // Dual tone (440+480 Hz, the classic ringback) with a gentle envelope so
    // it sounds like a real phone ringing rather than a harsh beep.
    for (const freq of [440, 480]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.5, t0 + 0.015);
      g.gain.setValueAtTime(0.5, t0 + (lengthMs - 20) / 1000);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + lengthMs / 1000);
      osc.connect(g).connect(master);
      osc.start(t0);
      osc.stop(t0 + lengthMs / 1000 + 0.05);
    }
  };

  // ring-ring…pause…ring-ring…pause (classic landline ringback cadence).
  const cycle = 500 + 200 + 500 + 1200; // ms
  for (let t = 0; t < durationMs - 400; t += cycle) {
    ring(t);
    ring(t + 700);
  }

  const end = setTimeout(() => {
    try { ctx.close(); } catch { /* noop */ }
  }, durationMs + 300);

  return () => {
    clearTimeout(end);
    try { ctx.close(); } catch { /* noop */ }
  };
}

function makeUtterance(text) {
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-IN';
  u.rate = 1;
  u.pitch = 1;
  return u;
}

/**
 * Play an AI reply with SpeechSynthesis. Returns { stop } so barge-in can cut
 * the audio instantly and locally.
 */
export function playReply(text, { onStart, onEnd } = {}) {
  if (!('speechSynthesis' in window)) {
    onStart?.();
    onEnd?.();
    return { stop: () => {} };
  }
  window.speechSynthesis.cancel();
  const u = makeUtterance(String(text || ''));
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    onEnd?.();
  };
  u.onstart = () => onStart?.();
  u.onend = finish;
  u.onerror = finish;
  window.speechSynthesis.speak(u);
  return {
    stop: () => {
      window.speechSynthesis.cancel();
      finish();
    },
  };
}

export function stopSpeech() {
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}

/**
 * Wake words for barge-in. The AI only stops talking mid-sentence when the
 * caller actually says one of these — plain background noise or side chatter
 * in an emergency must never cut the dispatcher off.
 */
export const WATCH_WORDS = [
  // English / transliterated
  'listen', 'suno', 'suraksha', 'stop', 'wait', 'hold on',
  'hello', 'hey', 'hi', 'excuse me', 'hello suraksha', 'hey suraksha',
  // Hindi
  'सुनो', 'सुनिए', 'सुन', 'रुको', 'रुक', 'नमस्ते', 'सुरक्षा',
  // Bengali
  'শোনো', 'শুনুন', 'নমস্কার',
  // Tamil
  'கேளுங்க', 'சொல்லுங்க', 'வணக்கம்',
  // Telugu
  'వినండి', 'ఆపండి', 'నమస్కారం',
  // Kannada
  'ಕೇಳಿ', 'ನಿಲ್ಲಿಸಿ', 'ನಮಸ್ಕಾರ',
  // Marathi
  'ऐका', 'थांब', 'नमस्कार',
];

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isLatin = (w) => /^[a-zA-Z\s]+$/.test(w);
const WATCH_SRC = WATCH_WORDS.map((w) => (isLatin(w) ? `\\b${esc(w)}\\b` : esc(w))).join('|');
const WATCH_ANY_RE = new RegExp(`(?:${WATCH_SRC})`, 'i');
const WATCH_LEAD_RE = new RegExp(`^(?:\\s*(?:${WATCH_SRC})\\s*[,.,!?।।]+\\s*)+`, 'i');

/** True when the live transcript contains any wake word. */
export function hasInterruptWord(text) {
  return WATCH_ANY_RE.test(String(text || ''));
}

/** Remove a leading wake-word command ("Listen, …", "सुनो, …") leaving the message. */
export function stripWakeWords(text) {
  let t = String(text || '').trim();
  let prev;
  do {
    prev = t;
    t = t.replace(WATCH_LEAD_RE, ' ').trim();
  } while (t !== prev && t.length > 0);
  return t;
}

/** Split a reply into short, complete spoken segments (sentences/clauses). */
export function splitSentences(text) {
  return String(text || '')
    .split(/(?<=[.!?…।])\s+/)
    .flatMap((s) => {
      const t = s.trim();
      if (!t) return [];
      if (t.length > 220) return t.split(/(?<=[,;:—])\s+/).map((c) => c.trim()).filter(Boolean);
      return [t];
    })
    .filter(Boolean);
}

/**
 * Prompt 6 — queue-based reply player. Sentences spoken one at a time (each
 * short enough for a natural back-and-forth feel), enqueued as streaming
 * chunks arrive. `clear()` cancels the ENTIRE queue instantly so barge-in
 * stops all pending speech, not just the current sentence.
 */
export function createReplyPlayer({ onStart, onIdle, lang = 'en-IN' } = {}) {
  if (!('speechSynthesis' in window)) {
    return {
      enqueue: () => {},
      get speaking() { return false; },
      clear: () => {},
      stop: () => {},
    };
  }

  let queue = [];
  let speaking = false;
  let gen = 0;

  const speakNext = () => {
    if (speaking) return;
    const text = queue.shift();
    if (text == null) { speaking = false; onIdle?.(); return; }
    const myGen = gen;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = 1;
    u.pitch = 1;
    const finish = () => {
      if (myGen !== gen) return;
      speaking = false;
      if (queue.length) speakNext();
      else onIdle?.();
    };
    u.onstart = () => { if (myGen === gen) { speaking = true; onStart?.(); } };
    u.onend = finish;
    u.onerror = finish;
    window.speechSynthesis.speak(u);
    speaking = true;
  };

  return {
    enqueue(text) {
      for (const part of splitSentences(text)) queue.push(part);
      if (!speaking) speakNext();
    },
    get speaking() {
      return speaking;
    },
    clear() {
      gen++;
      queue = [];
      speaking = false;
      window.speechSynthesis.cancel();
    },
    stop() {
      this.clear();
    },
  };
}

/**
 * Record one utterance segment from the shared mic stream (webm/opus).
 * start() begins the recorder; stop() returns a Promise<Blob | null>.
 */
export function createUtteranceRecorder(stream) {
  let recorder = null;
  let chunks = [];
  let recording = false;
  const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', ''].find((m) => !m || MediaRecorder.isTypeSupported(m));

  return {
    get recording() {
      return recording;
    },
    start() {
      if (!stream || recording) return;
      chunks = [];
      try {
        recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
        recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
        recorder.start(250);
        recording = true;
      } catch {
        recording = false;
      }
    },
    stop() {
      return new Promise((resolve) => {
        if (!recorder || !recording) { resolve(null); return; }
        const finish = () => {
          recording = false;
          try { recorder.stop(); } catch { /* noop */ }
        };
        recorder.onstop = () => {
          const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
          resolve(blob.size > 0 ? blob : null);
        };
        // Give ondataavailable one last tick before stopping.
        setTimeout(finish, 30);
      });
    },
  };
}

/**
 * Transcribe one utterance aligned to VAD boundaries: a single-shot
 * recognizer that runs while the user is speaking and resolves when they
 * pause. Returns { transcript, lang } or { transcript: '' } on silence.
 */
export function transcribeUtterance({ lang = 'en-IN', timeoutMs = 15000, onInterim } = {}) {
  return new Promise((resolve, reject) => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { resolve({ transcript: '', lang }); return; }
    const rec = new SR();
    rec.lang = lang;
    rec.continuous = false;
    rec.interimResults = true;
    const timer = setTimeout(() => { try { rec.stop(); } catch { /* noop */ } }, timeoutMs);
    let finalText = '';
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const chunk = e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText += ` ${chunk}`;
        else interim += chunk;
      }
      // Live interim so a wake word can interrupt the AI the instant it's heard.
      onInterim?.((finalText + ' ' + interim).trim());
    };
    rec.onerror = (e) => {
      clearTimeout(timer);
      if (e.error === 'no-speech' || e.error === 'aborted' || e.error === 'not-allowed') {
        resolve({ transcript: finalText.trim(), lang });
      } else {
        reject(new Error(`Speech error: ${e.error}`));
      }
    };
    rec.onend = () => {
      clearTimeout(timer);
      resolve({ transcript: finalText.trim(), lang });
    };
    try {
      rec.start();
    } catch (err) {
      clearTimeout(timer);
      reject(err);
    }
  });
}

/**
 * Speaker toggle: switches HTMLMediaElement output via setSinkId where the
 * browser exposes output-device selection. Not all browsers do (and replies
 * currently play through SpeechSynthesis, which has no output-device API), so
 * on unsupported browsers this intentionally becomes a no-op — we still keep
 * the visual toggle and a comment documenting the limitation.
 */
export async function trySetSinkId(audioEl, deviceId) {
  if (!audioEl || typeof audioEl.setSinkId !== 'function') return false;
  try {
    await audioEl.setSinkId(deviceId);
    return true;
  } catch {
    return false;
  }
}
