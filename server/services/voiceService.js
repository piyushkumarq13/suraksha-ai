/**
 * Voice SOS line — simulated speech-to-text + intent extraction.
 *
 * The web flow uses the browser Web Speech API (`SpeechRecognition`) to
 * transcribe live speech in the client's language, then POSTs the transcript
 * here. The server-side intent extraction below is keyword/rule based so the
 * whole SOS loop works in a demo with zero cloud dependencies.
 *
 * Production drop-ins (keep commented until wired up):
 *
 * 1) Whisper (OpenAI-compatible, local or hosted):
 *    const transcription = await fetch('https://api.openai.com/v1/audio/transcriptions', {
 *      method: 'POST',
 *      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
 *      body: formData, // audio blob + language hint
 *    }).then((r) => r.json());
 *    transcript = transcription.text;
 *
 * 2) Twilio Voice — receive an inbound call via TwiML, record the audio,
 *    then send the recording URL through Whisper:
 *    // <Response><Say>Suraksha SOS. Speak after the beep.</Say>
 *    //   <Record transcribe="true" transcribeCallback="/api/voice/transcription" />
 *    // </Response>
 *    const mediaUrl = `https://api.twilio.com/2010-04-01/Accounts/${sid}/Recordings/${recordingSid}`;
 *
 * 3) Google Translate free endpoint is already handled in translationService.js.
 */

const SUPPORTED_LANGUAGES = ['en', 'hi', 'bn', 'ta', 'te', 'mr', 'kn'];

// Keyword sets per language — used to guess the citizen's spoken language when
// the client does not supply one explicitly.
const LANGUAGE_HINTS = {
  en: ['flood', 'water', 'rain', 'earthquake', 'fire', 'help', 'urgent', 'injured'],
  hi: ['बाढ़', 'पानी', 'बारिश', 'भूकंप', 'आग', 'मदद', 'सहायता', 'घायल'],
  bn: ['বন্যা', 'পানি', 'বৃষ্টি', 'ভূমিকম্প', 'আগুন', 'সাহায্য', 'জরুরি'],
  ta: ['வெள்ளம்', 'தண்ணீர்', 'மழை', 'நிலநடுக்கம்', 'தீ', 'உதவி', 'அவசரம்'],
  te: ['వరద', 'నీరు', 'వర్షం', 'భూకంపం', 'అగ్ని', 'సహాయం', 'అత్యవసరం'],
  mr: ['पूर', 'पाणी', 'पाऊस', 'भूकंप', 'आग', 'मदत', 'तातडी'],
  kn: ['ಪ್ರವಾಹ', 'ನೀರು', 'ಮಳೆ', 'ಭೂಕಂಪ', 'ಬೆಂಕಿ', 'ಸಹಾಯ', 'ತುರ್ತು'],
};

// Disaster-type keywords per language — normalized to the English enum.
const DISASTER_KEYWORDS = {
  flood: ['flood', 'बाढ़', 'বন্যা', 'வெள்ளம்', 'వరద', 'पूर', 'ಪ್ರವಾಹ'],
  earthquake: ['earthquake', 'भूकंप', 'ভূমিকম্প', 'நிலநடுக்கம்', 'భూకంపం', 'भूकंप', 'ಭೂಕಂಪ'],
  cyclone: ['cyclone', 'storm', 'चक्रवात', 'ঘূর্ণিঝড়', 'புயல்', 'తుఫాను', 'वादळ', 'ಬಿರುಗಾಳಿ'],
  landslide: ['landslide', 'भूस्खलन', 'ভূমিধস', 'நிலச்சரிவு', 'కొండచరియ', 'दरड', 'ಭೂಕುಸಿತ'],
  fire: ['fire', 'आग', 'আগুন', 'தீ', 'అగ్ని', 'आग', 'ಬೆಂಕಿ'],
};

const SEVERITY_KEYWORDS = {
  critical: ['critical', 'very serious', 'dying', 'गंभीर', 'बहुत गंभीर', 'জরুরি', 'மிக மோசமான', 'చాలా ప్రమాదం'],
  severe: ['severe', 'major', 'big', 'गंभीर', 'बड़ा', 'ভয়াবহ', 'கடுமையான', 'తీవ్రమైన'],
  moderate: ['moderate', 'medium', 'बीच', 'মাঝারি', 'நடுத்தர', 'మధ్యస్థ'],
};

/**
 * Extract { disaster_type, severity_level, language, affected_population,
 * description } from a raw transcript. Pure, deterministic, rule-based.
 */
export function extractVoiceIntent(transcript, language) {
  const text = String(transcript || '').toLowerCase();

  // Guess language from keyword hints when not provided.
  let lang = SUPPORTED_LANGUAGES.includes(language) ? language : null;
  if (!lang) {
    for (const [candidate, words] of Object.entries(LANGUAGE_HINTS)) {
      if (words.some((w) => text.includes(w))) {
        lang = candidate;
        break;
      }
    }
  }
  lang = lang || 'en';

  let disasterType = 'other';
  for (const [type, words] of Object.entries(DISASTER_KEYWORDS)) {
    if (words.some((w) => text.includes(w))) {
      disasterType = type;
      break;
    }
  }

  let severity = 'moderate';
  for (const [level, words] of Object.entries(SEVERITY_KEYWORDS)) {
    if (words.some((w) => text.includes(w))) {
      severity = level;
      break;
    }
  }

  // Try to parse a people-count pattern like "about 20 people" / "करीब 30 लोग".
  let affected = null;
  const countMatch = text.match(/(\d{1,4})\s*(people|persons|लोग|জন|பேர்|మంది|लोक|ಜನ)/);
  if (countMatch) affected = Number(countMatch[1]);

  return {
    disaster_type: disasterType,
    severity_level: severity,
    language: lang,
    affected_population: affected,
    description: String(transcript || '').trim(),
  };
}

/**
 * Adapter for a browser/webhook voice transcription. In the web demo the
 * client sends { transcript, language, ... }; a Twilio webhook would send a
 * recording URL that we'd pipe through Whisper here.
 */
export async function resolveVoiceTranscript(payload) {
  if (payload?.transcript) return String(payload.transcript);
  if (payload?.RecordingUrl) {
    // Production: download the recording, send to Whisper, return text.
    // const audio = await fetch(payload.RecordingUrl).then((r) => r.arrayBuffer());
    // const form = new FormData();
    // form.append('file', new Blob([audio]), 'sos.mp3');
    // form.append('model', 'whisper-1');
    // return await fetch(WHISPER_URL, { method: 'POST', headers: { Authorization: `Bearer ${WHISPER_KEY}` }, body: form }).then((r) => r.json()).then((d) => d.text);
    throw new Error('Recording URL transcription requires a configured ASR provider');
  }
  throw new Error('No transcript or recording provided');
}
