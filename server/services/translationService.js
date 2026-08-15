/**
 * Translation service — used to normalize citizen descriptions (typed in their
 * chosen language) into English for storage / responder display.
 *
 * We use Google's free translate endpoint (no API key required) with a
 * pass-through fallback when the network is unavailable, so the flow always works.
 *
 * PRODUCTION: swap `translateViaGoogleFree` for a paid/signed provider
 * (Google Cloud Translation, DeepL, Azure Translator) behind an API key.
 */
export async function translateToEnglish(text, sourceLang) {
  if (!text || !text.trim()) return { text: '', detectedLang: sourceLang };
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
      sourceLang || 'auto'
    )}&tl=en&dt=t&q=${encodeURIComponent(text.slice(0, 2000))}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`translate http ${res.status}`);
    const data = await res.json();
    const translated = (data[0] || [])
      .map((seg) => seg[0])
      .join('')
      .trim();
    return { text: translated || text, detectedLang: data[2] || sourceLang };
  } catch (err) {
    // Network unavailable / blocked: pass through untranslated rather than fail the report.
    console.warn(`[translate] fallback to pass-through (${err.message})`);
    return { text, detectedLang: sourceLang, passthrough: true };
  }
}