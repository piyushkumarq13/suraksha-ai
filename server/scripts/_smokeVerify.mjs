import 'dotenv/config';
import { db } from '../models/db.js';

const t = await db.execute('SELECT responder_verification_token FROM dispatches WHERE responder_verification_token IS NOT NULL LIMIT 1');
console.log('TOKEN:', t.rows.length ? t.rows[0].responder_verification_token : 'NONE');
if (t.rows.length) {
  const token = t.rows[0].responder_verification_token;
  const res = await fetch(`http://localhost:4099/api/public/verify/${token}`);
  console.log('VERIFY STATUS:', res.status);
  console.log('VERIFY BODY:', JSON.stringify(await res.json(), null, 2));
}
const bad = await fetch('http://localhost:4099/api/public/verify/not_a_real_token');
console.log('BAD STATUS:', bad.status, JSON.stringify(await bad.json()));
