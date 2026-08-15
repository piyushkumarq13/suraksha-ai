import { DEV_MODE } from '../config/index.js';

/**
 * Email delivery service.
 *
 * In DEV_MODE the "email" is stubbed: the OTP/code is printed to the console and
 * also returned in the API response so you can complete the login flow locally.
 *
 * To go to production, implement `send` below using a real transactional
 * email provider (e.g. Resend, SendGrid, Postmark, AWS SES, Mailgun). For
 * example, with Resend:
 *
 *   import { Resend } from 'resend';
 *   const resend = new Resend(process.env.RESEND_API_KEY);
 *   await resend.emails.send({
 *     from: 'Suraksha AI <noreply@suraksha.example.org>',
 *     to: to,
 *     subject,
 *     html,
 *   });
 *
 * Keep the method signature: send({ to, subject, text, html, context })
 */
export async function sendEmail({ to, subject, text, context = {} }) {
  if (DEV_MODE) {
    // TODO(production): replace with real provider call. See comment above.
    console.log(`\n[email:stub] -> ${to}`);
    console.log(`[email:stub] subject: ${subject}`);
    if (text) console.log(`[email:stub] body:\n${text}\n`);
  }
  // Real provider plug-in point:
  // return asyncSendViaProvider({ to, subject, text });
  return { delivered: true, stubbed: true, context };
}