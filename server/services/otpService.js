import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { db } from '../models/db.js';
import { sendEmail } from './emailService.js';
import { DEV_MODE } from '../config/index.js';

const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes

export function generateOtp() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
}

/**
 * Create + "send" a 6-digit code for a login flow.
 * Returns the plaintext code ONLY in dev mode (to display / return in the API).
 * In production the code is hashed in the DB and sent over email only.
 */
export async function issueOtp({ purpose, identifier, toEmail }) {
  const code = generateOtp();
  const codeHash = await bcrypt.hash(code, 10);
  const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();

  await db.execute({
    sql: `INSERT INTO otp_codes (purpose, identifier, code_hash, expires_at, used, created_at)
          VALUES (?,?,?,?,0,?)`,
    args: [purpose, identifier, codeHash, expiresAt, new Date().toISOString()],
  });

  await sendEmail({
    to: toEmail,
    subject: 'Your Suraksha AI login code',
    text: `Your verification code is: ${code}\nIt expires in 10 minutes.`,
  });

  return { code: DEV_MODE ? code : undefined, expiresAt };
}

export async function verifyOtp({ purpose, identifier, code }) {
  if (!/^\d{6}$/.test(code || '')) return { ok: false, error: 'Code must be 6 digits' };

  const rows = await db.execute({
    sql: `SELECT id, code_hash, expires_at, used FROM otp_codes
          WHERE purpose = ? AND identifier = ? ORDER BY id DESC LIMIT 1`,
    args: [purpose, identifier],
  });
  const record = rows.rows[0];
  if (!record) return { ok: false, error: 'No code found for this session. Request a new one.' };
  if (record.used === 1) return { ok: false, error: 'Code already used. Request a new one.' };
  if (new Date(record.expires_at).getTime() < Date.now()) {
    return { ok: false, error: 'Code expired. Request a new one.' };
  }

  const ok = await bcrypt.compare(code, record.code_hash);
  if (!ok) return { ok: false, error: 'Incorrect code.' };

  await db.execute({ sql: 'UPDATE otp_codes SET used = 1 WHERE id = ?', args: [record.id] });
  return { ok: true };
}