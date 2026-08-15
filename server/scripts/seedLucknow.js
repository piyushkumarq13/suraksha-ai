import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { db, toJSON } from '../models/db.js';

// ---------------------------------------------------------------------------
// Lucknow (Uttar Pradesh) demo dataset.
// Rebuilds the demo tables so every report, shelter, NGO and risk point sits
// inside / around the Lucknow metropolitan region, so the public map, nearby
// listings and dashboards all show a dense, local dataset.
//
// Existing REAL login accounts are preserved and relocated to Lucknow:
//   - district_officials (all)
//   - NGO accounts for piyushofficial67@gmail.com + the demo NGO login
// Everything else (scattered test posts/NGOs/shelters) is cleared and reseeded.
// ---------------------------------------------------------------------------

const iso = (offsetMin = 0) => new Date(Date.now() + offsetMin).toISOString();

// Lucknow metropolitan core + well-known localities (lat, lng, name).
const LUCKNOW = {
  core: { lat: 26.8467, lng: 80.9462 },
  localities: [
    [26.8550, 80.9460, 'Hazratganj'],
    [26.8570, 80.9970, 'Gomti Nagar'],
    [26.8940, 80.9270, 'Aliganj'],
    [26.8760, 80.9810, 'Indira Nagar'],
    [26.8610, 80.9160, 'Chowk'],
    [26.8510, 80.9290, 'Aminabad'],
    [26.8620, 80.9230, 'Kaiserbagh'],
    [26.8310, 80.9190, 'Charbagh'],
    [26.8350, 80.9040, 'Aishbagh'],
    [26.8740, 80.9380, 'Mahanagar'],
    [26.8600, 80.9520, 'Nirala Nagar'],
    [26.8440, 80.8830, 'Rajajipuram'],
    [26.8330, 80.8850, 'Alambagh'],
    [26.8650, 80.9250, 'Thakurganj'],
    [26.8580, 80.9380, 'Sadar Bazaar'],
    [26.8630, 80.9190, 'Bara Bazaar'],
    [26.8930, 80.9560, 'Vikas Nagar'],
    [26.8170, 80.9300, 'Arjunganj'],
    [26.9040, 80.9620, 'Jankipuram'],
    [26.8910, 80.9740, 'Kukrail'],
    [26.6770, 80.9790, 'Mohanlalganj'],
    [26.9000, 80.7000, 'Malihabad'],
    [26.7870, 80.9580, 'Telibagh'],
    [26.8800, 80.9400, 'Jiamau'],
    [26.9700, 80.8400, 'Bakshi Ka Talab'],
    [26.8850, 81.0000, 'Chinhat'],
    [26.8660, 80.9980, 'Vibhuti Khand'],
    [26.7000, 80.9300, 'Kanpur Road'],
    [26.6800, 80.9500, 'Raebareli Road'],
    [26.8400, 80.8900, 'Kanshiram Nagar'],
  ],
};

function jitter(base, km = 2.5) {
  const deg = km / 111;
  const off = (r) => (Math.random() - 0.5) * 2 * deg;
  return {
    lat: Number((base[0] + off()).toFixed(6)),
    lng: Number((base[1] + off() / Math.cos((base[0] * Math.PI) / 180)).toFixed(6)),
  };
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randInt(min, max) {
  return Math.floor(min + Math.random() * (max - min + 1));
}

const TYPES = ['ngo', 'govt_rescue', 'hospital', 'fire_service'];
const SPECIALIZATIONS = [
  'flood_rescue', 'search_and_rescue', 'evacuation', 'fire_response', 'medical_triage',
  'critical_care', 'ambulance', 'collapsed_structure', 'hazmat', 'landslide_response',
  'debris_search', 'cyclone_evacuation', 'shelter_management', 'heavy_lifting',
];

const FIRST_NAMES = ['Arjun', 'Priya', 'Rahul', 'Sneha', 'Vikram', 'Ananya', 'Rohit', 'Kavya', 'Aditya', 'Meera', 'Sanjay', 'Divya', 'Ravi', 'Pooja', 'Nikhil', 'Aarti', 'Karan', 'Shreya', 'Manoj', 'Ishita', 'Alok', 'Nisha', 'Gaurav', 'Ritika', 'Deepak', 'Sunita', 'Amit', 'Swati', 'Rajesh', 'Neha'];
const LAST_NAMES = ['Sharma', 'Verma', 'Singh', 'Gupta', 'Yadav', 'Mishra', 'Tiwari', 'Srivastava', 'Pandey', 'Chauhan', 'Rastogi', 'Bajpai', 'Nigam', 'Tandon', 'Saxena', 'Tripathi', 'Dubey', 'Shukla', 'Bhatnagar', 'Seth', 'Mehrotra', 'Awasthi', 'Katiyar', 'Varshney', 'Agarwal', 'Maurya', 'Gautam', 'Dwivedi', 'Trivedi', 'Chaudhary'];

const ORG_NOUNS = {
  ngo: ['Rescue', 'Seva', 'Relief', 'Care', 'Mission', 'Foundation', 'Helping Hands', 'Aid', 'Samaritan', 'Assistance', 'Response', 'Recovery', 'Bachao', 'Sahayata', 'Upliftment'],
  govt_rescue: ['SDRF', 'NDRF', 'Civil Defence', 'Disaster Response', 'State Rescue', 'Quick Response', 'Flood Relief', 'Fire & Rescue'],
  hospital: ['City Hospital', 'District Hospital', 'Care Hospital', 'Medical Centre', 'Nursing Home', 'Trauma Centre', 'Civil Hospital', 'Multispecialty Hospital', 'Sanjeevani Hospital'],
  fire_service: ['Fire Brigade', 'Fire & Rescue Station', 'Fire Department', 'Emergency Fire Unit'],
};
const ORG_PREFIX = ['Lucknow', 'Uttar Pradesh', 'Gomti', 'Awadh', 'Nawab', 'City', 'District', 'State', 'Regional', 'Central'];

const DISASTER_TYPES = ['flood', 'fire', 'earthquake', 'landslide', 'cyclone', 'other'];
const SEVERITIES = ['minor', 'moderate', 'severe', 'critical'];
const DESCRIPTIONS = [
  'Water level rising rapidly, ground floor flooded. Families awaiting evacuation.',
  'Fire spreading through a market complex, thick smoke, possible cylinder leak nearby.',
  'Cracks appeared in residential buildings after tremors, residents evacuated.',
  'Road landslide blocking the main highway, debris on carriageway.',
  'Severe waterlogging across the colony, low-lying homes inundated.',
  'Collapsed structure after heavy rains, people possibly trapped.',
  'Tree uprooted on a busy road blocking traffic, minor injuries.',
  'Drain overflow causing flooding in the area, water entering homes.',
  'Building facade damaged, tiles falling onto footpath.',
  'Gas leak reported near residential area, evacuation advised.',
];

async function main() {
  // -- Clear the demo/transactional tables (safe order) --------------------
  await db.execute('DELETE FROM report_confirmations');
  await db.execute('DELETE FROM emergency_contacts');
  await db.execute('DELETE FROM chat_messages');
  await db.execute('DELETE FROM victim_triage_records');
  await db.execute('DELETE FROM team_live_status');
  await db.execute('DELETE FROM dispatches');
  await db.execute('DELETE FROM disaster_alerts');
  await db.execute('DELETE FROM broadcast_alerts');
  await db.execute('DELETE FROM media_files');
  await db.execute('DELETE FROM otp_codes');
  await db.execute('DELETE FROM call_disaster_links');
  await db.execute('DELETE FROM call_messages');
  await db.execute('DELETE FROM call_sessions');
  await db.execute('DELETE FROM disaster_posts');
  await db.execute('DELETE FROM audit_log');
  await db.execute('DELETE FROM shelters');
  await db.execute('DELETE FROM citizens');

  // -- Preserve real NGO accounts, relocate their orgs to Lucknow ----------
  const keepAccounts = await db.execute(
    `SELECT a.id AS acc_id, a.ngo_id, a.email FROM ngo_accounts a
     WHERE a.email IN ('piyushofficial67@gmail.com','operations@chennairapidrescue.org')`
  );
  const keptNgoIds = keepAccounts.rows.map((r) => Number(r.ngo_id));

  // Delete all OTHER ngo accounts + their orgs.
  await db.execute('DELETE FROM ngo_accounts WHERE ngo_id NOT IN (SELECT id FROM ngo_registrations WHERE id IN (' + keptNgoIds.join(',') + '))');
  if (keptNgoIds.length) {
    await db.execute('DELETE FROM ngo_registrations WHERE id NOT IN (' + keptNgoIds.join(',') + ')');
  } else {
    await db.execute('DELETE FROM ngo_registrations');
  }

  // -- District officials: relocate to Lucknow ------------------------------
  await db.execute("UPDATE district_officials SET district_name = 'Lucknow'");

  // -- NGO registration number series ---------------------------------------
  const regCounter = { ngo: 200, govt_rescue: 100, hospital: 300, fire_service: 400 };

  function nextReg(type) {
    const pre = { ngo: 'UP/NGO', govt_rescue: 'UP/GOV', hospital: 'UP/HOS', fire_service: 'UP/FIRE' }[type];
    const n = regCounter[type]++;
    return `${pre}/${n}`;
  }

  // -- Build the organisation roster ----------------------------------------
  // We want a healthy spread of every type across the metro. ~48 verified orgs
  // + a handful left unverified so the district "approval queue" has content.
  const orgs = [];
  for (let i = 0; i < 48; i++) {
    const type = TYPES[i % TYPES.length];
    const loc = jitter([LUCKNOW.core.lat, LUCKNOW.core.lng], randInt(3, 14));
    const name = `${pick(ORG_PREFIX)} ${pick(ORG_NOUNS[type])} ${pick(LAST_NAMES)} #${i + 1}`;
    const first = pick(FIRST_NAMES);
    const last = pick(LAST_NAMES);
    const specCount = randInt(2, 4);
    const specs = [];
    while (specs.length < specCount) {
      const s = pick(SPECIALIZATIONS);
      if (!specs.includes(s)) specs.push(s);
    }
    orgs.push({
      name, type,
      lat: loc.lat, lng: loc.lng,
      radius: randInt(15, 45),
      specs,
      ambulances: type === 'hospital' ? randInt(4, 12) : randInt(1, 6),
      volunteers: randInt(20, 160),
      verified: i % 9 !== 0 ? 1 : 0,   // ~5 unverified for the approval queue
      contactName: `${first} ${last}`,
      phone: `+91-9${randInt(1000, 9999)}-${randInt(10000, 99999)}`,
      email: `ops.${last.toLowerCase()}.${i + 1}@suraksha-demo.in`,
    });
  }

  // Ensure the kept (real) orgs are verified and on Lucknow.
  for (const kid of keptNgoIds) {
    const loc = jitter([LUCKNOW.core.lat, LUCKNOW.core.lng], 5);
    await db.execute({
      sql: `UPDATE ngo_registrations SET
            headquarters_lat = ?, headquarters_lng = ?, service_radius_km = 30,
            verified = 1, type = CASE WHEN type IS NULL THEN 'ngo' ELSE type END
            WHERE id = ?`,
      args: [loc.lat, loc.lng, kid],
    });
  }

  const ngoIds = [];
  for (const o of orgs) {
    const { lastInsertRowid } = await db.execute({
      sql: `INSERT INTO ngo_registrations
        (name, type, registration_number, headquarters_lat, headquarters_lng, service_radius_km,
         specializations, ambulance_count, volunteer_count, verified, contact_name, contact_phone, contact_email)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      args: [o.name, o.type, nextReg(o.type), o.lat, o.lng, o.radius,
        toJSON(o.specs), o.ambulances, o.volunteers, o.verified,
        o.contactName, o.phone, o.email],
    });
    ngoIds.push(Number(lastInsertRowid));
  }
  const verifiedNgoIds = [...keptNgoIds];
  for (let i = 0; i < ngoIds.length; i++) {
    if (orgs[i].verified) verifiedNgoIds.push(ngoIds[i]);
  }

  // -- Citizens (Lucknow) -----------------------------------------------------
  const citizenIds = [];
  for (let i = 0; i < 40; i++) {
    const loc = jitter([LUCKNOW.core.lat, LUCKNOW.core.lng], 10);
    const name = `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`;
    const email = i % 4 === 0 ? `${name.toLowerCase().replace(/ /g, '.')}${i}@example.com` : null;
    const { lastInsertRowid } = await db.execute({
      sql: `INSERT INTO citizens (email, name, preferred_language, last_known_location_lat, last_known_location_lng, created_at, verified)
            VALUES (?,?,?,?,?,?,?)`,
      args: [email, name, 'en', loc.lat, loc.lng, iso(-randInt(10, 3000)), i % 3 === 0 ? 1 : 0],
    });
    citizenIds.push(Number(lastInsertRowid));
  }

  // -- Disaster posts: 140 reports, all in/around Lucknow ---------------------
  const postIds = [];
  const posts = [];
  for (let i = 0; i < 140; i++) {
    const base = pick(LUCKNOW.localities);
    const loc = jitter(base, randInt(1, 4));
    const disasterType = pick(DISASTER_TYPES);
    const severity = pick(SEVERITIES);
    // Keep most active so the live map stays populated; sprinkle resolved + a couple false alarms.
    const statusRoll = Math.random();
    const status = statusRoll < 0.12 ? 'resolved' : statusRoll < 0.14 ? 'false_alarm' : 'active';
    const confirmed = randInt(0, 20);
    const token = `trk_lko_${(i + 1).toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    const citizen = Math.random() < 0.3 ? pick(citizenIds) : null;
    const reporter = citizen == null && Math.random() < 0.4 ? `+91-9${randInt(1000, 9999)}-${randInt(10000, 99999)}` : null;
    const description = `${pick(DESCRIPTIONS)} (${base[2]})`;
    const createdMin = -randInt(5, 2500);

    const { lastInsertRowid } = await db.execute({
      sql: `INSERT INTO disaster_posts
        (citizen_id, reporter_contact, disaster_type, severity_level, location_lat, location_lng,
         description, media, affected_population, status, confirmation_count, tracking_token, is_quick_sos, created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      args: [citizen, reporter, disasterType, severity, loc.lat, loc.lng,
        description, toJSON([]), randInt(5, 300), status, confirmed, token, Math.random() < 0.2 ? 1 : 0, iso(createdMin)],
    });
    postIds.push(Number(lastInsertRowid));
    posts.push({ id: Number(lastInsertRowid), type: disasterType, lat: loc.lat, lng: loc.lng, status, ngoAssigned: null });
  }

  // -- Alerts: attach 2-4 nearby verified NGOs to the ACTIVE posts -------------
  const activePostIds = posts.filter((p) => p.status === 'active').map((p) => p.id);
  const alertIdsByPost = {};
  for (const pid of activePostIds) {
    const post = posts.find((p) => p.id === pid);
    const assignCount = randInt(2, 4);
    const chosen = [];
    while (chosen.length < assignCount && chosen.length < verifiedNgoIds.length) {
      const ng = pick(verifiedNgoIds);
      if (!chosen.includes(ng)) chosen.push(ng);
    }
    const createdMin = randInt(1, 400);
    for (let k = 0; k < chosen.length; k++) {
      const status = k === 0 ? (Math.random() < 0.4 ? 'claimed' : 'sent') : 'viewed';
      const claimedAt = status === 'claimed' ? iso(-createdMin + randInt(1, 60)) : null;
      const { lastInsertRowid } = await db.execute({
        sql: `INSERT INTO disaster_alerts (post_id, ngo_id, distance_km, status, sent_at, claimed_at)
              VALUES (?,?,?,?,?,?)`,
        args: [pid, chosen[k], Number((Math.random() * 8 + 1).toFixed(1)), status, iso(-createdMin), claimedAt],
      });
      if (status === 'claimed') {
        posts.find((p) => p.id === pid).ngoAssigned = chosen[k];
        alertIdsByPost[pid] = Number(lastInsertRowid);
      }
    }
  }

  // -- Dispatches for the claimed alerts ---------------------------------------
  const dispatchRows = [];
  for (const pid of activePostIds) {
    const alertId = alertIdsByPost[pid];
    if (!alertId) continue;
    const post = posts.find((p) => p.id === pid);
    const ngoId = post.ngoAssigned;
    const statusRoll = Math.random();
    const status = statusRoll < 0.3 ? 'completed' : statusRoll < 0.6 ? 'on_scene' : 'en_route';
    const route = {
      waypoints: [
        [post.lat, post.lng],
        [post.lat + (Math.random() - 0.5) * 0.01, post.lng + (Math.random() - 0.5) * 0.01],
        [post.lat + (Math.random() - 0.5) * 0.02, post.lng + (Math.random() - 0.5) * 0.02],
      ],
      steps: [
        { instruction: 'Head north on the main road', distance_km: 1.2 },
        { instruction: 'Turn left at the junction', distance_km: 0.8 },
        { instruction: 'Arrive at the incident', distance_km: 0.4 },
      ],
      hazards: ['Waterlogged road', 'Heavy traffic'],
      distanceKm: Number((Math.random() * 8 + 1).toFixed(1)),
      duration_min: randInt(5, 25),
    };
    const { lastInsertRowid } = await db.execute({
      sql: `INSERT INTO dispatches (alert_id, ngo_id, team_id, responder_name, responder_verification_token,
        route_data, eta_minutes, status, started_at, completed_at)
        VALUES (?,?,?,?,?,?,?,?,?,?)`,
      args: [alertId, ngoId, null, `Team ${pick(LAST_NAMES)} #${randInt(1, 9)}`,
        `res_verify_${Math.random().toString(16).slice(2, 10)}`,
        toJSON(route), route.duration_min, status, iso(-randInt(1, 300)), status === 'completed' ? iso(-randInt(1, 120)) : null],
    });
    dispatchRows.push(Number(lastInsertRowid));

    // Team live status for deployed NGOs.
    await db.execute({
      sql: `INSERT INTO team_live_status (ngo_id, current_lat, current_lng, status, current_load, max_capacity, updated_at)
            VALUES (?,?,?,?,?,?,?)`,
      args: [ngoId, post.lat + (Math.random() - 0.5) * 0.005, post.lng + (Math.random() - 0.5) * 0.005,
        status === 'completed' ? 'idle' : 'en_route', randInt(0, 4), randInt(4, 8), iso(-randInt(0, 60))],
    });
  }

  // -- Victim triage records for a sample of severe/critical posts -------------
  for (const pid of activePostIds) {
    const post = posts.find((p) => p.id === pid);
    const sev = Math.random() < 0.5 ? 'critical' : 'moderate';
    if (Math.random() < 0.35) {
      const victimCount = randInt(1, 4);
      for (let v = 0; v < victimCount; v++) {
        await db.execute({
          sql: `INSERT INTO victim_triage_records (post_id, victim_reference, severity, estimated_lat, estimated_lng, detected_at, assigned_team_id)
                VALUES (?,?,?,?,?,?,?)`,
          args: [pid, `VIC-LKO-${String(v + 1).padStart(3, '0')}`, sev,
            post.lat + (Math.random() - 0.5) * 0.002, post.lng + (Math.random() - 0.5) * 0.002, iso(-randInt(1, 200)), null],
        });
      }
    }
  }

  // -- Shelters across Lucknow -------------------------------------------------
  const shelterNames = [
    'Gomti Nagar Relief Shelter', 'Aliganj Community Hall Shelter', 'Hazratganj Public School Shelter',
    'Indira Nagar Sports Stadium Shelter', 'Charbagh Railway Relief Camp', 'Kukrail School Shelter',
    'Vibhuti Khand Community Centre', 'Jankipuram Relief Shelter', 'Mahanagar Degree College Shelter',
    'Telibagh Govt School Shelter', 'Rajajipuram Community Shelter', 'Chinhat College Shelter',
    'Bakshi Ka Talab Relief Camp', 'Mohanlalganj Town Hall Shelter', 'Vikas Nagar Auditorium Shelter',
    'Aishbagh Bus Terminal Shelter', 'Sadar Bazaar School Shelter', 'Malihabad Block Shelter',
    'Kanshiram Nagar Shelter', 'Bara Bazaar Govt School Shelter',
  ];
  let shelterIds = [];
  for (const name of shelterNames) {
    const loc = pick(LUCKNOW.localities);
    const j = jitter(loc, 2);
    const capacity = randInt(200, 1200);
    const occupancy = randInt(0, Math.round(capacity * 0.7));
    const { lastInsertRowid } = await db.execute({
      sql: `INSERT INTO shelters (name, location_lat, location_lng, capacity, current_occupancy, contact_phone, verified)
            VALUES (?,?,?,?,?,?,1)`,
      args: [name, j.lat, j.lng, capacity, occupancy, `+91-5${randInt(2200, 2999)}-${randInt(100000, 999999)}`],
    });
    shelterIds.push(Number(lastInsertRowid));
  }

  // -- Report confirmations to match seeded counts ------------------------------
  for (const p of posts) {
    if (p.status !== 'active') continue;
    const n = posts.find((x) => x.id === p.id);
    // just use the stored confirmation_count value from the post.
    const count = await db.execute({ sql: 'SELECT confirmation_count FROM disaster_posts WHERE id = ?', args: [p.id] });
    const c = Number(count.rows[0].confirmation_count);
    for (let k = 0; k < c; k++) {
      await db.execute({
        sql: 'INSERT INTO report_confirmations (post_id, confirmer_ip_or_session, created_at) VALUES (?,?,?)',
        args: [p.id, `sess_${Math.random().toString(36).slice(2, 10)}`, iso(-randInt(1, 1000))],
      });
    }
  }

  // -- A few chat threads + broadcasts + audit -----------------------------------
  for (let i = 0; i < 8 && i < activePostIds.length; i++) {
    const pid = activePostIds[i];
    const conv = `conv_lko_${pid}`;
    await db.execute({
      sql: 'INSERT INTO chat_messages (conversation_id, sender_type, sender_id, message_text, attached_media, created_at) VALUES (?,?,?,?,?,?)',
      args: [conv, 'citizen', null, 'Please send help, water still rising here.', null, iso(-randInt(1, 400))],
    });
    await db.execute({
      sql: 'INSERT INTO chat_messages (conversation_id, sender_type, sender_id, message_text, attached_media, created_at) VALUES (?,?,?,?,?,?)',
      args: [conv, 'ai_assistant', 'suraksha-ai', 'A rescue team has been dispatched. ETA ~15 minutes.', null, iso(-randInt(1, 380))],
    });
  }
  await db.execute({
    sql: `INSERT INTO broadcast_alerts (incident_id, channel, message_text, recipient_group, sent_at)
          VALUES (?,?,?,?,?)`,
    args: [activePostIds[0], 'sms', 'Heavy rain in Lucknow. Avoid low-lying areas. Shelters open at Gomti Nagar.', 'citizens_near_incident', iso(-60)],
  });
  await db.execute({
    sql: `INSERT INTO broadcast_alerts (incident_id, channel, message_text, recipient_group, sent_at)
          VALUES (?,?,?,?,?)`,
    args: [activePostIds[1] || null, 'push', 'Flood alert: Kanpur Road area. Move to higher ground.', 'citizens_near_incident', iso(-120)],
  });

  const official = await db.execute('SELECT id FROM district_officials ORDER BY id LIMIT 1');
  const officialId = official.rows[0]?.id;
  await db.execute({
    sql: `INSERT INTO audit_log (entity_type, entity_id, action, actor_type, actor_id, notes, created_at)
          VALUES ('disaster_post', ?, 'report_verified', 'district_official', ?, 'Verified after field check', ?)`,
    args: [activePostIds[0], officialId, iso(-50)],
  });

  const summary = {
    posts: postIds.length,
    active_posts: activePostIds.length,
    orgs: ngoIds.length,
    verified_orgs: verifiedNgoIds.length,
    shelters: shelterIds.length,
    citizens: citizenIds.length,
    dispatches: dispatchRows.length,
  };
  console.log('[seedLucknow] dataset rebuilt for Lucknow, UP.');
  console.log(JSON.stringify(summary, null, 2));
  console.log('   District officials relocated to Lucknow (logins unchanged).');
  console.log('   NGO demo login: operations@chennairapidrescue.org / ' + (process.env.SEED_NGO_PASSWORD || 'ngo@123'));
  console.log('   NGO real login: piyushofficial67@gmail.com (password unchanged).');
  process.exit(0);
}

main().catch((err) => {
  console.error('[seedLucknow] failed:', err);
  process.exit(1);
});
