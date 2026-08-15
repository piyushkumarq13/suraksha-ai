/**
 * Voice SOS line — browser speech-to-text wrapper.
 *
 * Uses the Web Speech API (`SpeechRecognition`) to transcribe the citizen's
 * spoken SOS in their own language, then POSTs the transcript to the server
 * endpoint (/api/disasters/voice) which does the intent extraction.
 *
 * Production drop-in (keep): swap `transcribe()` for a Whisper or Twilio-Voice
 * flow — the server side already supports both (see
 * server/services/voiceService.js).
 */

export function speechSupported() {
  return typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

/**
 * Transcribe speech until the user stops talking (continuous + interim).
 * Resolves with the final transcript and the detected language tag.
 */
export function transcribe({ lang = 'en-IN', onInterim, timeoutMs = 30000 } = {}) {
  return new Promise((resolve, reject) => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      reject(new Error('Speech recognition is not supported in this browser'));
      return;
    }
    const rec = new SR();
    rec.lang = lang;
    rec.continuous = true;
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
      onInterim?.(finalText.trim() + (interim ? ` ${interim}` : ''));
    };
    rec.onerror = (e) => {
      clearTimeout(timer);
      // 'no-speech' is common if the mic stays silent — treat as empty, not fatal.
      if (e.error === 'no-speech' || e.error === 'aborted') resolve({ transcript: finalText.trim(), lang });
      else reject(new Error(`Speech error: ${e.error}`));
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
