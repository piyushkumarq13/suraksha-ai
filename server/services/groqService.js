import {
  GROQ_API_KEY,
  GROQ_BASE_URL,
  GROQ_STT_MODEL,
  GROQ_LLM_MODEL,
  GROQ_LLM_FALLBACK,
} from '../config/index.js';

const LANGUAGES = ['en', 'hi', 'bn', 'ta', 'te', 'mr', 'kn'];

export const hasKey = () => Boolean(GROQ_API_KEY);

const AFFIRMATIVE_WORDS = ['yes', 'yeah', 'yep', 'yup', 'sure', 'okay', 'ok'];
const AFFIRMATIVE_PHRASES = [
  'confirm', 'report it', 'report this', 'please report', 'go ahead', 'do it', 'proceed',
  'send help', 'correct', 'right',
  'haan', 'han ji', 'ji', 'theek hai', 'हां', 'हाँ', 'ठीक है', 'হ্যাঁ', 'ஆம்', 'అవును', 'होय', 'ಹೌದು',
];
const NEGATIVE_INCLUDES = [
  'nope', "don't", 'dont', 'do not', 'not yet', 'wait', 'hold on', 'never', 'cancel',
  'stop', 'नहीं', 'नाही', 'ना', 'இல்லை', 'కాదు', 'ಇಲ್ಲ',
];
const NEGATIVE_WORDS = ['no', 'nah'];

/**
 * Did the caller explicitly confirm ("yes", "report it", "send help", …)?
 * Any negative word overrides. Used as the hard gate before dispatching help.
 */
export function isAffirmative(text = '') {
  const lower = String(text).toLowerCase().trim();
  if (!lower) return false;
  for (const w of NEGATIVE_WORDS) {
    if (new RegExp(`(^|[^a-z])${w}([^a-z]|$)`, 'i').test(lower)) return false;
  }
  if (NEGATIVE_INCLUDES.some((w) => lower.includes(w))) return false;
  for (const w of AFFIRMATIVE_WORDS) {
    if (new RegExp(`(^|[^a-z])${w}([^a-z]|$)`, 'i').test(lower)) return true;
  }
  return AFFIRMATIVE_PHRASES.some((w) => lower.includes(w));
}

/** Minimal safe disambiguation of spoken language for the demo editor. */
export function guessLanguage(text = '', explicit) {
  if (LANGUAGES.includes(explicit)) return explicit;
  const lower = String(text).toLowerCase();
  const maps = {
    hi: ['बाढ़', 'पानी', 'मदद', 'भूकंप', 'आग', 'घायल', 'सहायता'],
    bn: ['বন্যা', 'পানি', 'সাহায্য', 'আগুন', 'জরুরি'],
    ta: ['வெள்ளம்', 'நீர்', 'உதவி', 'தீ', 'அவசரம்'],
    te: ['వరద', 'నీరు', 'సహాయం', 'అగ్ని', 'అత్యవసరం'],
    mr: ['पूर', 'पाणी', 'मदत', 'आग', 'तातडी'],
    kn: ['ಪ್ರವಾಹ', 'ನೀರು', 'ಸಹಾಯ', 'ಬೆಂಕಿ', 'ತುರ್ತು'],
  };
  for (const [lang, words] of Object.entries(maps)) {
    if (words.some((w) => lower.includes(w))) return lang;
  }
  return 'en';
}

const TYPE_KEYWORDS = {
  flood: ['flood', 'बाढ़', 'বন্যা', 'வெள்ளம்', 'వరద', 'पूर', 'ಪ್ರವಾಹ'],
  cyclone: ['cyclone', 'storm', 'चक्रवात', 'புயல்', 'তুফান'],
  earthquake: ['earthquake', 'भूकंप', 'நிலநடுக்கம்', 'భూకంపం', 'ভূমিকম্প'],
  landslide: ['landslide', 'भूस्खलन', 'நிலச்சரிவு', 'భూకంపం'],
  fire: ['fire', 'आग', 'தீ', 'ಅಗ್ನಿ', 'আগুন'],
};

export function extractType(text = '') {
  const lower = String(text).toLowerCase();
  for (const [type, words] of Object.entries(TYPE_KEYWORDS)) {
    if (words.some((w) => lower.includes(w))) return type;
  }
  return 'other';
}

export function extractCount(text = '') {
  const m = String(text).toLowerCase().match(/(\d{1,4})\s*(?:people|persons|लोग|জন|பேர்|మంది|लोक|ಜನ|जन)/);
  return m ? Number(m[1]) : null;
}

export function extractSeverity(text = '') {
  const lower = String(text).toLowerCase();
  const maps = {
    critical: ['critical', 'dying', 'unconscious', 'गंभीर', 'মারাত্মক'],
    severe: ['severe', 'major', 'big', 'bad', 'hurt', 'injured', 'गंभीर', 'বড়'],
    moderate: ['moderate', 'medium'],
  };
  for (const [level, words] of Object.entries(maps)) {
    if (words.some((w) => lower.includes(w))) return level;
  }
  return 'severe';
}

/**
 * Transcribe an uploaded audio turn. In the web demo the client already runs
 * the browser Web Speech API and POSTs the text, so `text` is almost always
 * provided and this never reaches the network. When real audio is uploaded and
 * no valid API key is present we refuse rather than silently mis-transcribe.
 */
export async function transcribeAudio({ blob, language, text } = {}) {
  if (text) return { text: String(text), provider: 'client-speech-api' };
  if (!blob) throw Object.assign(new Error('No audio to transcribe'), { status: 400 });
  if (!hasKey()) {
    throw Object.assign(
      new Error('Audio transcription requires GROQ_API_KEY (or transcribe on the client first)'),
      { status: 501 }
    );
  }
  const form = new FormData();
  form.append('file', blob, 'turn.webm');
  form.append('model', GROQ_STT_MODEL);
  if (language) form.append('language', language);
  const res = await fetch(`${GROQ_BASE_URL}/audio/transcriptions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${GROQ_API_KEY}` },
    body: form,
  });
  if (!res.ok) throw new Error(`Transcription failed: ${res.status}`);
  const data = await res.json();
  return { text: data.text, provider: 'whisper' };
}

/**
 * Conversations. Real Groq path (when GROQ_API_KEY is set) sends the full
 * history and lets the model either reply or call `create_emergency_report`.
 * When a key is configured the app is Groq-only: a Groq failure is surfaced as
 * an error rather than silently falling back to offline canned replies.
 * Without a key we run a deterministic editor that has identical observable
 * behaviour — it asks one short question per turn, and when the disaster type
 * and location are known it asks for the caller's explicit confirmation before
 * raising the dispatch tool call.
 */
export async function chatCompletion({ messages, tools, session, lastUserText, suggestedType }) {
  const text = String(lastUserText || '');

  if (hasKey()) {
    const tryModel = async (model) => {
      const res = await fetch(`${GROQ_BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${GROQ_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages,
          tools: tools || undefined,
          tool_choice: tools?.length ? 'auto' : undefined,
          temperature: 0.2,
          max_tokens: 300,
        }),
      });
      return res;
    };
    try {
      const res = await tryModel(GROQ_LLM_MODEL);
      if (res.ok) {
        const data = await res.json();
        const choice = data.choices?.[0]?.message;
        return { provider: 'groq', model: GROQ_LLM_MODEL, content: choice?.content || '', tool_calls: choice?.tool_calls || [] };
      }
      if (res.status === 429) {
        const fb = await tryModel(GROQ_LLM_FALLBACK);
        if (fb.ok) {
          const data = await fb.json();
          const choice = data.choices?.[0]?.message;
          return { provider: 'groq-fallback', model: GROQ_LLM_FALLBACK, content: choice?.content || '', tool_calls: choice?.tool_calls || [] };
        }
        throw new Error(`Groq rate limited (429) and fallback model also failed: ${fb.status}`);
      }
      throw new Error(`Groq LLM request failed: ${res.status}`);
    } catch (err) {
      throw err; // Groq-only when a key is configured — never silently go offline.
    }
  }

  const resolvedType = extractType(text) !== 'other' ? extractType(text) : suggestedType || session?.suggested_type || 'other';
  const hasCoords = Boolean(session && (session.lat || session.lng));

  if (resolvedType === 'other') {

    return {
      provider: 'mock',
      content: 'I hear you. Please tell me what is happening — is it a flood, a fire, an earthquake or something else?',
      tool_calls: [],
    };
  }
  if (!hasCoords) {
    return {
      provider: 'mock',
      content: `Thank you — I've noted a ${resolvedType} situation. About where are you right now?`,
      tool_calls: [],
    };
  }
  if (!isAffirmative(text)) {
    return {
      provider: 'mock',
      content: `Before I dispatch help — I've noted a ${resolvedType} situation at your current location. Shall I report this to the rescue teams now? Just say yes to confirm.`,
      tool_calls: [],
    };
  }
  return {
    provider: 'mock',
    content: '',
    tool_calls: [
      {
        id: `tool_${Date.now()}`,
        type: 'function',
        function: {
          name: 'create_or_update_emergency_report',
          arguments: JSON.stringify({
            disaster_type: resolvedType,
            description: text || `A ${resolvedType} reported by voice call`,
            severity: extractSeverity(text),
            headcount: extractCount(text),
          }),
        },
      },
    ],
  };
}

/**
 * Streaming Groq chat completion (SSE). Requires GROQ_API_KEY (the caller is
 * already Groq-only when the key is set). Yields deltas:
 *   { type: 'delta', text }                      — each content token run
 *   { type: 'complete', content, tool_calls, finish_reason }
 *                                                — once, at end of the stream
 * Tool-call arguments are accumulated across deltas into complete objects.
 */
export async function* streamGroqChat({ messages, tools }) {
  if (!hasKey()) {
    throw Object.assign(new Error('Streaming chat requires GROQ_API_KEY'), { status: 501 });
  }
  // Guard the SSE stream: a stalled request must never hang the live call.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  const signal = controller.signal;

  const request = async (model) => fetch(`${GROQ_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${GROQ_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages,
      tools: tools || undefined,
      tool_choice: tools?.length ? 'auto' : undefined,
      temperature: 0.3,
      max_tokens: 320,
      stream: true,
    }),
    signal,
  });

  let res = await request(GROQ_LLM_MODEL);
  let modelUsed = GROQ_LLM_MODEL;
  if (res.status === 429) {
    const fb = await request(GROQ_LLM_FALLBACK);
    if (!fb.ok) throw new Error(`Groq rate limited (429) and fallback model also failed: ${fb.status}`);
    res = fb;
    modelUsed = GROQ_LLM_FALLBACK;
  }
  if (!res.ok) throw new Error(`Groq LLM stream failed: ${res.status}`);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let content = '';
  let finishReason = null;
  let deltaCount = 0;
  const calls = {}; // index -> { id, name, arguments }

  const flush = (line) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return;
    const data = trimmed.slice(5).trim();
    if (!data || data === '[DONE]') return;
    let json;
    try { json = JSON.parse(data); } catch { return; }
    const choice = json.choices?.[0];
    if (!choice) return;
    if (choice.finish_reason) finishReason = choice.finish_reason;
    const delta = choice.delta || {};
    if (delta.content) {
      content += delta.content;
      deltaCount++;
      return { type: 'delta', text: delta.content };
    }
    if (Array.isArray(delta.tool_calls)) {
      for (const tc of delta.tool_calls) {
        const idx = tc.index ?? 0;
        calls[idx] = calls[idx] || { id: null, name: '', arguments: '' };
        if (tc.id) calls[idx].id = tc.id;
        if (tc.function?.name) calls[idx].name = tc.function.name;
        if (tc.function?.arguments) calls[idx].arguments += tc.function.arguments;
      }
      return null;
    }
    return null;
  };

  try {
  while (true) {
  const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) {
      const ev = flush(line);
      if (ev) yield ev;
    }
  }
  if (buffer) {
    const ev = flush(buffer);
    if (ev) yield ev;
  }
} catch (err) {
  if (err?.name === 'AbortError') throw new Error('Groq stream timed out after 30s');
  throw err;
} finally {
  clearTimeout(timer);
}

  const toolCalls = Object.values(calls).map((c) => ({
    id: c.id,
    type: 'function',
    function: { name: c.name, arguments: c.arguments },
  }));

  yield { type: 'complete', content, tool_calls: toolCalls, finish_reason: finishReason };
}

/** A short, natural, freshly-generated greeting the AI "says" when answering. */
export async function generateGreeting(language) {
  if (hasKey()) {
    try {
      const out = await chatCompletion({
        messages: [
          { role: 'system', content: 'You are Suraksha Safe AI, a calm, multilingual emergency voice assistant that has just answered a disaster-helpline call. Speak like a real phone dispatcher: short, warm, natural.' },
          { role: 'user', content: 'Say one short, natural spoken greeting (1-2 short sentences, no lists, no markdown) that identifies you as Suraksha AI, says you are listening, and asks in a single sentence what is happening. Reply only with the greeting text.' },
        ],
        tools: [],
        session: {},
        lastUserText: 'greeting',
        suggestedType: null,
      });
      const text = String(out.content || '').trim();
      if (text && text.length < 200) return text;
    } catch { /* fall through to template */ }
  }
  const pool = [
    `Hi, this is Suraksha Safe AI. I'm listening. Tell me what's happening and roughly where you are.`,
    `Suraksha AI here on the line. Take a breath — I'm with you. What's going on, and where abouts are you?`,
    `This is Suraksha Safe AI. I've got you. Tell me what's happening, and about where you are right now.`,
    `Suraksha AI answering. I'm ready to help. First, what's happening right now, and where are you?`,
  ];
  return pool[Math.floor(Math.random() * pool.length)];
}