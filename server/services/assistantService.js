import { db } from '../models/db.js';
import { chatCompletion, hasKey } from './groqService.js';

/**
 * In-app AI assistant for citizens.
 *
 * When GROQ_API_KEY is set, replies come from the Groq LLM with a read-only
 * system prompt (the same chatCompletion used by the voice call). Without a
 * key it falls back to a deterministic keyword/rule engine that answers
 * questions about shelters, active incidents, first aid and how the platform
 * works. Every exchange is persisted in chat_messages so the district can
 * audit it.
 */

const FIRST_AID = `First aid basics:
1. Check response — shake gently, call out. If unresponsive, call 108/112 immediately.
2. Stop severe bleeding — press a clean cloth firmly on the wound, keep pressure until help arrives.
3. Recovery position — roll an unconscious breathing person onto their side, tilt the head back.
4. Do NOT move someone with a suspected back/neck injury unless there is immediate danger.
5. Burns — cool under running water 10+ minutes, no ice, no toothpaste. Cover loosely with clean cloth.`;

function nearestShelter(shelters, lat, lng) {
  let best = null;
  for (const s of shelters) {
    const d = Math.hypot((s.location_lat || 0) - lat, (s.location_lng || 0) - lng) * 111;
    if (!best || d < best.distance_km) best = { s, distance_km: Number(d.toFixed(1)) };
  }
  return best;
}

const ASSISTANT_SYSTEM_PROMPT = [
  'You are Suraksha Saarthi, the public helper of the Suraksha AI disaster-response platform.',
  'Answer citizens briefly and helpfully in the same language they write in.',
  'Topics you know: nearby verified shelters, active incidents, first aid basics, how to report an emergency, how to track a report, how responders and district authorities work.',
  'If the person is in immediate danger, tell them to call 112 right now and raise a Quick SOS.',
  'Do not invent facts about specific shelters or incidents you cannot see; give general guidance and point them to the app’s live map and Quick SOS.',
].join(' ');

/** Pure rule engine — returns the assistant reply for a citizen message. */
export async function answer(citizenMessage, { lat = 21.15, lng = 79.08 } = {}) {
  const text = String(citizenMessage || '').toLowerCase();
  const include = (...words) => words.some((w) => text.includes(w));

  if (include('hello', 'hi ', 'hey', 'namaste', 'नमस्ते')) {
    return 'Hello! I am Suraksha Saarthi. Ask me about shelters, active incidents, first aid, or how to report an emergency.';
  }
  if (include('first aid', 'injured', 'bleeding', 'burn', 'help someone', 'pratham', 'फर्स्ट')) {
    return FIRST_AID;
  }
  if (include('shelter', 'safe place', 'refuge', 'sharan')) {
    const rows = await db.execute(
      `SELECT id, name, location_lat, location_lng, capacity, current_occupancy, contact_phone
       FROM shelters WHERE verified = 1 ORDER BY name LIMIT 20`
    );
    if (!rows.rows.length) return 'No verified shelters are currently listed in your area.';
    const near = nearestShelter(rows.rows, lat, lng);
    if (near) {
      const s = near.s;
      const avail = Math.max(0, (s.capacity || 0) - (s.current_occupancy || 0));
      return `${s.name} is the nearest verified shelter (~${near.distance_km} km away), capacity ${s.capacity}, ${avail} slots free. Phone: ${s.contact_phone || 'n/a'}. Tap "Find shelters" on the map to see all of them.`;
    }
    return 'Use the "Find shelters" button on the map — I found verified shelters nearby.';
  }
  if (include('active incident', 'incident', 'disaster', 'सक्रिय')) {
    const rows = await db.execute(
      `SELECT disaster_type, severity_level, COUNT(*) AS n FROM disaster_posts WHERE status = 'active' GROUP BY disaster_type, severity_level`
    );
    if (!rows.rows.length) return 'No active incidents right now. Stay safe and keep an eye on the live map.';
    return `Active incidents: ${rows.rows.map((r) => `${r.disaster_type} (${r.severity_level}) x${r.n}`).join(', ')}. Responders have been alerted automatically.`;
  }
  if (include('report', 'how do i', 'sos', 'quick sos')) {
    return 'Tap "Quick SOS" to send an instant alert with your location — no account needed. For more detail, use the Report form to add photos, a description and up to 2 emergency contacts.';
  }
  if (include('track', 'status of my report')) {
    return 'After you report, you get a tracking link. Share it with anyone — they can follow live updates from the responder without an account.';
  }
  if (include('help', 'emergency')) {
    return 'If this is an emergency: call 112 right now, then tap Quick SOS so responders get your live location instantly.';
  }
  if (include('ngos', 'who helps', 'volunteer', 'responder')) {
    return 'Suraksha automatically notifies the nearest verified NGOs and their rescue teams. District authorities see everything on the command dashboard and can dispatch teams or issue public broadcasts.';
  }

  return 'I can help with shelters, active incidents, first aid, tracking your report, and how to raise a Quick SOS. Try "nearest shelter" or "first aid".';
}

/** Persist one user turn and return the assistant reply. */
export async function chatWithAssistant({ message, senderId = 'anon', lat, lng }) {
  const now = new Date().toISOString();
  const conversationId = `citizen:${senderId}`;

  await db.execute({
    sql: 'INSERT INTO chat_messages (conversation_id, sender_type, sender_id, message_text, created_at) VALUES (?,?,?,?,?)',
    args: [conversationId, 'citizen', senderId, String(message || ''), now],
  });

  // Groq-powered replies when a key is set (with conversation history);
  // otherwise the deterministic rule engine below.
  let reply = null;
  if (hasKey()) {
    try {
      const history = (await getConversation({ senderId, limit: 10 })).slice(0, -1); // drop the just-saved user turn
      const msgs = [
        { role: 'system', content: ASSISTANT_SYSTEM_PROMPT },
        ...history.map((m) => ({
          role: m.sender_type === 'citizen' ? 'user' : 'assistant',
          content: String(m.message_text),
        })),
        { role: 'user', content: String(message || '') },
      ];
      const out = await chatCompletion({
        messages: msgs,
        tools: [],
        session: { lat: lat ?? null, lng: lng ?? null },
        lastUserText: String(message || ''),
      });
      const groqReply = String(out.content || '').trim();
      if (groqReply) reply = groqReply;
    } catch {
      reply = null; // fall back to the rule engine
    }
  }
  if (!reply) reply = await answer(message, { lat, lng });

  await db.execute({
    sql: 'INSERT INTO chat_messages (conversation_id, sender_type, sender_id, message_text, created_at) VALUES (?,?,?,?,?)',
    args: [conversationId, 'ai_assistant', 'assistant', reply, new Date().toISOString()],
  });

  return { reply, conversation_id: conversationId, created_at: now };
}

/** Recent messages in a citizen's conversation (used to resume the widget). */
export async function getConversation({ senderId = 'anon', limit = 50 }) {
  const conversationId = `citizen:${senderId}`;
  const rows = await db.execute({
    sql: 'SELECT sender_type, message_text, created_at FROM chat_messages WHERE conversation_id = ? ORDER BY id DESC LIMIT ?',
    args: [conversationId, limit],
  });
  return rows.rows.reverse();
}
