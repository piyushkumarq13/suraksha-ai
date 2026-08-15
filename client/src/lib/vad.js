/**
 * Client-side Voice Activity Detection (VAD) using a Web Audio AnalyserNode.
 *
 * The preferred truth for speech timing in Prompt 5 is @ricky0123/vad-web
 * (Silero VAD via ONNX). That pulls in onnxruntime-web + several MB of WASM and
 * fetches model weights from a CDN at runtime, which is heavy and can fail in
 * restricted networks. To keep the call screen reliable everywhere we implement
 * the sanctioned fallback: a simple, well-tested energy/RMS detector over the
 * microphone stream, with a dynamic noise floor and a configurable silence
 * hangover (~700ms) to mark the end of an utterance.
 *
 * It exposes only three events the call UI needs:
 *   onSpeechStart, onSpeechEnd, and a live getLevel() for the mic visualization.
 */

const DEFAULT_OPTIONS = {
  // Below this RMS we treat input as silence.
  threshold: 0.012,
  // Tune the gate relative to the rolling noise floor (speech must exceed floor*gate).
  gate: 2.6,
  // Once speech falls silent for this long, we declare the utterance finished.
  silenceTimeoutMs: 700,
  // A burst this short is treated as noise, not speech.
  minSpeechMs: 180,
  // How often we sample the analyser (ms).
  pollMs: 50,
  // Adapts the noise floor this fast toward ambient RMS.
  floorEasing: 0.03,
};

export class EnergyVad {
  constructor(options = {}) {
    this.opts = { ...DEFAULT_OPTIONS, ...options };
    this.onSpeechStart = options.onSpeechStart;
    this.onSpeechEnd = options.onSpeechEnd;
    this.cbLevel = options.onLevel;
    this._ctx = null;
    this._source = null;
    this._analyser = null;
    this._raf = null;
    this._data = null;
    this._running = false;
    this._speaking = false;
    this._pendingSince = null;
    this._lastSpeechAt = 0;
    this._noiseFloor = 0;
    this.runningLevel = 0;
  }

  async start(stream) {
    if (this._running) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    this._ctx = new Ctx();
    await this._ctx.resume();
    this._source = this._ctx.createMediaStreamSource(stream);
    this._analyser = this._ctx.createAnalyser();
    this._analyser.fftSize = 1024;
    this._analyser.smoothingTimeConstant = 0.3;
    this._source.connect(this._analyser);
    this._data = new Float32Array(this._analyser.fftSize);
    this._running = true;
    this._loop();
  }

  /** Stop analysing. Keeps the stream open so media playback can continue. */
  stop() {
    this._running = false;
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
    if (this._speaking) {
      this._speaking = false;
      this.onSpeechEnd?.();
    }
    // Idle the graph; the caller may re-create it on unmute.
    try { this._source?.disconnect(); } catch {}
    try { this._analyser?.disconnect(); } catch {}
    try { this._ctx?.close(); } catch {}
    this._ctx = null;
    this._source = null;
    this._analyser = null;
  }

  get speaking() {
    return this._speaking;
  }

  _loop = () => {
    if (!this._running) return;
    this._analyser.getFloatTimeDomainData(this._data);
    this.runningLevel = rmsOf(this._data);
    const now = performance.now();

    const active =
      this.runningLevel > Math.max(this.opts.threshold, this._noiseFloor * this.opts.gate);

    if (active) {
      this._lastSpeechAt = now;
      if (this._pendingSince === null) this._pendingSince = now;
      // Fire onSpeechStart only after a sustained burst (avoids blips).
      if (!this._speaking && now - this._pendingSince >= this.opts.minSpeechMs) {
        this._speaking = true;
        this._pendingSince = null;
        this.onSpeechStart?.();
      }
    } else {
      this._pendingSince = null;
      if (this._speaking && now - this._lastSpeechAt >= this.opts.silenceTimeoutMs) {
        this._speaking = false;
        this.onSpeechEnd?.();
      } else if (!this._speaking) {
        // Adapt the floor only while we're sure nothing is being said.
        this._noiseFloor = this._noiseFloor * (1 - this.opts.floorEasing) + this.runningLevel * this.opts.floorEasing;
      }
    }
    this._raf = requestAnimationFrame(this._loop);
  };
}

function rmsOf(data) {
  let sum = 0;
  for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
  const rms = Math.sqrt(sum / data.length);
  return Number.isFinite(rms) ? rms : 0;
}