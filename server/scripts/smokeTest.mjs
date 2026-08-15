// Dev smoke test for the reporting → matching pipeline.
const BASE = 'http://localhost:4000';

async function createReport(payload) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(payload)) fd.append(k, typeof v === 'object' ? JSON.stringify(v) : v);
  const res = await fetch(`${BASE}/api/disasters`, { method: 'POST', body: fd });
  return { status: res.status, body: await res.json() };
}

async function ngoLogin() {
  const r1 = await fetch(`${BASE}/api/auth/ngo/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'operations@chennairapidrescue.org', password: 'ngo@123' }),
  }).then((r) => r.json());
  const r2 = await fetch(`${BASE}/api/auth/ngo/verify-otp`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'operations@chennairapidrescue.org', code: r1.devCode }),
  }).then((r) => r.json());
  return r2;
}

const createRes = await createReport({
  disaster_type: 'fire',
  severity_level: 'critical',
  lat: '13.03',
  lng: '80.24',
  description: 'godown on fire, maybe cylinders inside',
  language: 'hi',
  reporter_contact: 'test.reporter@example.com',
  emergency_contacts: JSON.stringify([
    { contact_name: 'Ravi', contact_method: 'phone', contact_value: '+919900000001' },
    { contact_name: 'Sita', contact_method: 'email', contact_value: 'sita@example.com' },
  ]),
  session_id: 'sess-verify-1',
});
console.log('CREATE', createRes.status, JSON.stringify(createRes.body));

const token = createRes.body?.tracking_token;
const postId = createRes.body?.post_id;
if (token) {
  const track = await fetch(`${BASE}/api/disasters/track/${token}`).then((r) => r.json());
  console.log('TRACK phase=', track.phase, 'alerts=', track.alerts.length, 'ngo names=', track.alerts.map((a) => a.ngo_name));
  console.log('TRACK confirmations=', track.post.confirmation_count);
}

if (postId) {
  const c = await fetch(`${BASE}/api/disasters/${postId}/confirm`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ session_id: 'sess-2' }),
  }).then((r) => r.json());
  console.log('CONFIRM', JSON.stringify(c));
}

const ngo = await ngoLogin();
console.log('NGO token issued', !!ngo.token);
if (ngo.token && postId) {
  const track2 = await fetch(`${BASE}/api/disasters/track/${token}`).then((r) => r.json());
  // Claim OUR alert (Chennai Rapid Rescue is ngo_id 1).
  const mine = track2.alerts.find((a) => a.ngo_name === 'Chennai Rapid Rescue');
  const alertId = mine?.id;
  if (alertId) {
    const claim = await fetch(`${BASE}/api/ngo/alerts/${alertId}/claim`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ngo.token}` },
    }).then(async (r) => ({ status: r.status, body: await r.json() }));
    console.log('CLAIM', claim.status, JSON.stringify({ eta: claim.body.eta_minutes, route_source: claim.body.route?.source, hazards: claim.body.route?.hazards?.length, responder: claim.body.responder_name }));
    const track3 = await fetch(`${BASE}/api/disasters/track/${token}`).then((r) => r.json());
    console.log('TRACK after claim phase=', track3.phase, 'dispatch status=', track3.dispatches?.[0]?.status, 'eta=', track3.dispatches?.[0]?.eta_minutes);

    const dispatchId = track3.dispatches?.[0]?.id;
    if (dispatchId) {
      const adv = await fetch(`${BASE}/api/ngo/dispatches/${dispatchId}/status`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ngo.token}` },
      }).then(async (r) => ({ status: r.status, body: await r.json() }));
      console.log('ADVANCE', adv.status, JSON.stringify(adv.body));
      const track4 = await fetch(`${BASE}/api/disasters/track/${token}`).then((r) => r.json());
      console.log('TRACK after advance phase=', track4.phase, 'dispatch status=', track4.dispatches?.[0]?.status);
    }

    // Triage upload (mock CV) on our post.
    const fd = new FormData();
    fd.append('photos', new Blob(['fake-image-bytes'], { type: 'image/jpeg' }), 'triage.jpg');
    const triage = await fetch(`${BASE}/api/ngo/posts/${postId}/triage`, {
      method: 'POST', headers: { Authorization: `Bearer ${ngo.token}` }, body: fd,
    }).then(async (r) => ({ status: r.status, body: await r.json() }));
    console.log('TRIAGE', triage.status, 'victims=', triage.body.victims?.length, 'sev=', triage.body.victims?.map((v) => v.severity));
  } else {
    console.log('NO alert owned by Chennai Rapid Rescue for this post');
  }
}
process.exit(0);