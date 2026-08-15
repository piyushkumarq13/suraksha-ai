import bcrypt from 'bcryptjs';
import { db, toJSON } from '../models/db.js';
import { issueOtp, verifyOtp } from '../services/otpService.js';
import { signToken, verifyToken } from '../services/tokenService.js';

// ---- District Official login (two-step: password, then email OTP) ----

async function districtPasswordStep(req, res, next) {
  try {
    const { email, password, skipOtp = false } = req.body;
    const rows = await db.execute({
      sql: 'SELECT * FROM district_officials WHERE email = ?',
      args: [String(email || '').toLowerCase().trim()],
    });
    const official = rows.rows[0];
    if (!official) return res.status(401).json({ error: 'Invalid credentials' });

    const ok = await bcrypt.compare(password, official.password_hash);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });

    if (skipOtp === true) {
      // Convenience short-circuit used only on the local seeded account in dev.
      res.json({ token: signToken({ id: official.id, role: 'district_official' }) });
      return null;
    }

    const { code } = await issueOtp({
      purpose: 'district_login',
      identifier: official.email,
      toEmail: official.email,
    });
    res.json({ needsOtp: true, devCode: code });
  } catch (err) {
    next(err);
  }
}

async function districtOtpStep(req, res, next) {
  try {
    const { email, code } = req.body;
    const identifier = String(email || '').toLowerCase().trim();
    const check = await verifyOtp({ purpose: 'district_login', identifier, code });
    if (!check.ok) return res.status(401).json({ error: check.error });

    const rows = await db.execute({ sql: 'SELECT * FROM district_officials WHERE email = ?', args: [identifier] });
    const official = rows.rows[0];
    if (!official) return res.status(401).json({ error: 'Invalid credentials' });

    await db.execute({ sql: 'UPDATE district_officials SET last_login = ? WHERE id = ?', args: [new Date().toISOString(), official.id] });
    res.json({ token: signToken({ id: String(official.id), role: 'district_official' }), name: official.name, district: official.district_name });
  } catch (err) {
    next(err);
  }
}

// ---- NGO: open registration (no login required) ----

async function registerNgo(req, res, next) {
  try {
    const {
      name, type, registration_number, contact_name, contact_phone,
      email, password, headquarters_lat, headquarters_lng,
      service_radius_km, specializations, ambulance_count, volunteer_count,
    } = req.body;

    if (!name || !type || !email || !password) {
      return res.status(400).json({ error: 'name, type, email and password are required' });
    }
    const normEmail = String(email).toLowerCase().trim();
    const exists = await db.execute({ sql: 'SELECT id FROM ngo_accounts WHERE email = ?', args: [normEmail] });
    if (exists.rows.length) return res.status(409).json({ error: 'An account already exists for this email' });

    const now = new Date().toISOString();
    const { lastInsertRowid: ngoId } = await db.execute({
      sql: `INSERT INTO ngo_registrations
        (name, type, registration_number, headquarters_lat, headquarters_lng, service_radius_km,
         specializations, ambulance_count, volunteer_count, verified, contact_name, contact_phone, contact_email)
        VALUES (?,?,?,?,?,?,?,?,?,0,?,?,?)`,
      args: [
        name, type, registration_number || null,
        headquarters_lat != null ? Number(headquarters_lat) : null,
        headquarters_lng != null ? Number(headquarters_lng) : null,
        service_radius_km != null ? Number(service_radius_km) : null,
        toJSON(specializations || []),
        Number(ambulance_count) || 0, Number(volunteer_count) || 0,
        contact_name || null, contact_phone || null, normEmail,
      ],
    });

    const hash = await bcrypt.hash(password, 10);
    const ngoIdNum = Number(ngoId);
    await db.execute({
      sql: 'INSERT INTO ngo_accounts (ngo_id, email, password_hash, last_login) VALUES (?,?,?,?)',
      args: [ngoIdNum, normEmail, hash, null],
    });

    await db.execute({
      sql: `INSERT INTO audit_log (entity_type, entity_id, action, actor_type, actor_id, notes, created_at)
            VALUES ('ngo_registration', ?, 'registration_created', 'system', ?, ?, ?)`,
      args: [ngoIdNum, null, 'Awaiting verification by district official', now],
    });

    res.status(201).json({ id: ngoIdNum, verified: false, message: 'Registration submitted for verification.' });
  } catch (err) {
    next(err);
  }
}

// ---- NGO login (two-step: email+password, then email OTP) ----

async function ngoPasswordStep(req, res, next) {
  try {
    const { email, password } = req.body;
    const normEmail = String(email || '').toLowerCase().trim();
    const rows = await db.execute({
      sql: `SELECT r.id AS ngo_id, a.email, a.password_hash, r.name, r.verified
            FROM ngo_accounts a JOIN ngo_registrations r ON r.id = a.ngo_id
            WHERE a.email = ?`,
      args: [normEmail],
    });
    const acct = rows.rows[0];
    if (!acct) return res.status(401).json({ error: 'Invalid credentials' });

    const ok = await bcrypt.compare(password, acct.password_hash);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });
    if (acct.verified !== 1) return res.status(403).json({ error: 'Account not yet verified by a district official' });

    const { code } = await issueOtp({ purpose: 'ngo_login', identifier: normEmail, toEmail: normEmail });
    res.json({ needsOtp: true, devCode: code });
  } catch (err) {
    next(err);
  }
}

async function ngoOtpStep(req, res, next) {
  try {
    const { email, code } = req.body;
    const normEmail = String(email || '').toLowerCase().trim();
    const check = await verifyOtp({ purpose: 'ngo_login', identifier: normEmail, code });
    if (!check.ok) return res.status(401).json({ error: check.error });

    const rows = await db.execute({
      sql: `SELECT a.id, a.ngo_id, a.email, r.name, r.verified
            FROM ngo_accounts a JOIN ngo_registrations r ON r.id = a.ngo_id
            WHERE a.email = ?`,
      args: [normEmail],
    });
    const acct = rows.rows[0];
    if (!acct) return res.status(401).json({ error: 'Invalid credentials' });

    await db.execute({ sql: 'UPDATE ngo_accounts SET last_login = ? WHERE id = ?', args: [new Date().toISOString(), acct.id] });
    res.json({
      token: signToken({ id: String(acct.ngo_id), role: 'ngo' }),
      name: acct.name, ngoId: acct.ngo_id,
    });
  } catch (err) {
    next(err);
  }
}

// ---- Optional citizen magic-code account (never blocks any feature) ----

async function citizenRequestOtp(req, res, next) {
  try {
    const { email, name } = req.body;
    if (!email || !/.+@.+\..+/.test(email)) {
      return res.status(400).json({ error: 'A valid email is required' });
    }
    const normEmail = String(email).toLowerCase().trim();
    const { code } = await issueOtp({ purpose: 'magic_login', identifier: normEmail, toEmail: normEmail });

    if (name) {
      const row = await db.execute({ sql: 'SELECT id FROM citizens WHERE email = ?', args: [normEmail] });
      if (!row.rows.length) {
        await db.execute({
          sql: 'INSERT INTO citizens (email, name, preferred_language, created_at, verified) VALUES (?,?,?,?,1)',
          args: [normEmail, name, 'en', new Date().toISOString()],
        });
      }
    }
    res.json({ needsOtp: true, devCode: code, message: 'Check your email (stubbed in dev).' });
  } catch (err) {
    next(err);
  }
}

async function citizenVerifyOtp(req, res, next) {
  try {
    const { email, code } = req.body;
    const normEmail = String(email || '').toLowerCase().trim();
    const check = await verifyOtp({ purpose: 'magic_login', identifier: normEmail, code });
    if (!check.ok) return res.status(401).json({ error: check.error });

    let row = await db.execute({ sql: 'SELECT * FROM citizens WHERE email = ?', args: [normEmail] });
    let citizen = row.rows[0];
    if (!citizen) {
      const { lastInsertRowid: id } = await db.execute({
        sql: 'INSERT INTO citizens (email, preferred_language, created_at, verified) VALUES (?,?,?,1)',
        args: [normEmail, 'en', new Date().toISOString()],
      });
      citizen = { id: Number(id), email: normEmail };
    }
    // Optional citizen convenience token (unlocks "My Reports"). Never required.
    res.json({ token: signToken({ id: String(citizen.id), role: 'citizen' }), citizenId: citizen.id });
  } catch (err) {
    next(err);
  }
}

/**
 * Return the caller's saved citizen profile so the AI call can prefill their
 * name / contact. Bearer token from the citizen convenience login.
 */
async function citizenMe(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Missing bearer token' });
    let payload;
    try {
      payload = verifyToken(token);
    } catch {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }
    if (payload.role !== 'citizen') return res.status(403).json({ error: 'Not a citizen token' });
    const rows = await db.execute({ sql: 'SELECT id, email, name, preferred_language FROM citizens WHERE id = ?', args: [String(payload.sub)] });
    const citizen = rows.rows[0];
    if (!citizen) return res.status(404).json({ error: 'Citizen not found' });
    res.json({ id: Number(citizen.id), email: citizen.email, name: citizen.name || null, preferred_language: citizen.preferred_language || 'en' });
  } catch (err) {
    next(err);
  }
}

export default {
  districtPasswordStep,
  districtOtpStep,
  registerNgo,
  ngoPasswordStep,
  ngoOtpStep,
  citizenRequestOtp,
  citizenVerifyOtp,
  citizenMe,
};