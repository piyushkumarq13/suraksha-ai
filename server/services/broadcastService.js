import { db } from '../models/db.js';
import { emitTo } from './socketBus.js';

/**
 * District public broadcast composer.
 *
 * In the demo, broadcasts are persisted to broadcast_alerts and delivered over
 * the socket to connected citizens; the SMS/WhatsApp/email senders are the same
 * mocked adapters used for alert notifications.
 *
 * Production drop-ins (keep commented):
 *   - Twilio: client.messages.create({ to, from, body }) for SMS/WhatsApp.
 *   - SES/SendGrid: sendEmail() for email.
 *   - FCM/WebPush: emitTo('role:citizen', 'broadcast:new', payload).
 */

const CHANNELS = ['whatsapp', 'sms', 'push', 'email'];

/** Persist a broadcast and push it live to any connected citizens. */
export async function createBroadcast({ incident_id, channel, message_text, recipient_group, actorId }) {
  const channelFinal = CHANNELS.includes(channel) ? channel : 'push';
  const now = new Date().toISOString();

  const { lastInsertRowid: idRaw } = await db.execute({
    sql: `INSERT INTO broadcast_alerts (incident_id, channel, message_text, recipient_group, sent_at)
          VALUES (?,?,?,?,?)`,
    args: [incident_id ? Number(incident_id) : null, channelFinal, String(message_text || ''), recipient_group || 'all', now],
  });
  const id = Number(idRaw);

  await db.execute({
    sql: `INSERT INTO audit_log (entity_type, entity_id, action, actor_type, actor_id, notes, created_at)
          VALUES ('broadcast', ?, 'broadcast_created', 'district_official', ?, ?, ?)`,
    args: [id, actorId, `Public broadcast via ${channelFinal} to ${recipient_group || 'all'}`, now],
  });

  // Live socket push to citizens (and mirror to the district room for the UI).
  emitTo('role:citizen', 'broadcast:new', { id, incident_id, channel: channelFinal, message_text, recipient_group, sent_at: now });
  emitTo('role:district_official', 'broadcast:new', { id, incident_id, channel: channelFinal, message_text, recipient_group, sent_at: now });

  return { id, incident_id, channel: channelFinal, message_text, recipient_group, sent_at: now };
}
