import { DEV_MODE } from '../config/index.js';

/**
 * SMS delivery service — used to auto-notify emergency contacts / reporter as a
 * report progresses.
 *
 * Stub in dev: logs the message. PRODUCTION: plug in a provider (Twilio, MSG91,
 * Gupshup — all common in India) behind an API key, e.g. Twilio:
 *
 *   import twilio from 'twilio';
 *   const client = twilio(process.env.TWILIO_SID, process.env.TWILIO_AUTH_TOKEN);
 *   await client.messages.create({ from: TWILIO_NUMBER, to, body });
 */
export async function sendSms({ to, body }) {
  if (DEV_MODE) {
    console.log(`\n[sms:stub] -> ${to}`);
    console.log(`[sms:stub] ${body}\n`);
  }
  return { delivered: true, stubbed: true };
}