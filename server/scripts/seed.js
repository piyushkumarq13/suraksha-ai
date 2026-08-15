import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { db, toJSON } from '../models/db.js';

const iso = (offsetMin = 0) => new Date(Date.now() + offsetMin).toISOString();

async function main() {
  const count = await db.execute('SELECT COUNT(*) AS n FROM ngo_registrations');
  if (count.rows[0].n > 0) {
    console.log('[seed] database already has data, skipping.');
    process.exit(0);
  }

  const { lastInsertRowid: ngo1 } = await db.execute({
    sql: `INSERT INTO ngo_registrations
      (name, type, registration_number, headquarters_lat, headquarters_lng, service_radius_km,
       specializations, ambulance_count, volunteer_count, verified, contact_name, contact_phone, contact_email)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    args: [
      'Chennai Rapid Rescue', 'ngo', 'NGO/2021/0451', 13.0827, 80.2707, 25,
      toJSON(['flood_rescue', 'search_and_rescue', 'evacuation']), 4, 40, 1,
      'Aravind Kumar', '+91-98400-11223', 'operations@chennairapidrescue.org',
    ],
  });

  const { lastInsertRowid: ngo2 } = await db.execute({
    sql: `INSERT INTO ngo_registrations
      (name, type, registration_number, headquarters_lat, headquarters_lng, service_radius_km,
       specializations, ambulance_count, volunteer_count, verified, contact_name, contact_phone, contact_email)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    args: [
      'District Fire & Rescue Unit', 'fire_service', 'GOV/TN/FIRE/104', 13.0031, 80.2494, 35,
      toJSON(['fire_response', 'collapsed_structure', 'hazmat']), 6, 60, 1,
      'R. Meenakshi', '+91-98401-22113', 'control@tnfire.gov.in',
    ],
  });

  const { lastInsertRowid: ngo3 } = await db.execute({
    sql: `INSERT INTO ngo_registrations
      (name, type, registration_number, headquarters_lat, headquarters_lng, service_radius_km,
       specializations, ambulance_count, volunteer_count, verified, contact_name, contact_phone, contact_email)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    args: [
      'Siddharth City Hospital', 'hospital', 'HOS/AP/778', 13.0524, 80.2745, 20,
      toJSON(['medical_triage', 'critical_care', 'ambulance']), 8, 120, 1,
      'Dr. Lakshmi Rao', '+91-98402-33441', 'emergency@siddharthhospital.org',
    ],
  });

  const { lastInsertRowid: ngo4 } = await db.execute({
    sql: `INSERT INTO ngo_registrations
      (name, type, registration_number, headquarters_lat, headquarters_lng, service_radius_km,
       specializations, ambulance_count, volunteer_count, verified, contact_name, contact_phone, contact_email)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    args: [
      'Landslide Rapid Response Team', 'govt_rescue', 'GOV/UT/DM/881', 11.1271, 78.6569, 40,
      toJSON(['landslide_response', 'debris_search', 'heavy_lifting']), 2, 35, 1,
      'Col. S. Varadan', '+91-98403-55671', 'lrr@dm.gov.in',
    ],
  });

  const { lastInsertRowid: ngo5 } = await db.execute({
    sql: `INSERT INTO ngo_registrations
      (name, type, registration_number, headquarters_lat, headquarters_lng, service_radius_km,
       specializations, ambulance_count, volunteer_count, verified, contact_name, contact_phone, contact_email)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    args: [
      'Coastal Cyclone Task Force', 'ngo', 'NGO/2022/0922', 8.5241, 76.9366, 30,
      toJSON(['cyclone_evacuation', 'flood_rescue', 'shelter_management']), 3, 55, 0,
      'M. Fathima', '+91-98404-78123', 'cctf@cyclonetaskforce.org',
    ],
  });

  // NGO login account (one of the verified ones)
  const ngoPasswordHash = await bcrypt.hash(process.env.SEED_NGO_PASSWORD || 'ngo@123', 10);
  await db.execute({
    sql: 'INSERT INTO ngo_accounts (ngo_id, email, password_hash) VALUES (?,?,?)',
    args: [ngo1, 'operations@chennairapidrescue.org', ngoPasswordHash],
  });

  // District official account
  const officialPasswordHash = await bcrypt.hash(process.env.SEED_DISTRICT_PASSWORD || 'official@123', 10);
  const { lastInsertRowid: officialId } = await db.execute({
    sql: 'INSERT INTO district_officials (name, district_name, email, password_hash) VALUES (?,?,?,?)',
    args: [
      'Priya Raman',
      'Chennai',
      process.env.SEED_DISTRICT_EMAIL || 'dm.chennai@example.gov.in',
      officialPasswordHash,
    ],
  });

  // Citizens (lightweight, one verified with email for the demo account)
  const { lastInsertRowid: citizenId } = await db.execute({
    sql: 'INSERT INTO citizens (email, name, preferred_language, last_known_location_lat, last_known_location_lng, created_at, verified) VALUES (?,?,?,?,?,?,?)',
    args: ['anand.sharma@example.com', 'Anand Sharma', 'en', 13.0635, 80.2567, iso(-360), 1],
  });
  await db.execute({
    sql: 'INSERT INTO citizens (email, name, preferred_language, created_at, verified) VALUES (?,?,?,?,0)',
    args: [null, 'Ramesh Nair', 'ta', iso(-200)],
  });

  // Sample disaster posts (varied severity, some anonymous, some with reporter_contact)
  const token = (t) => `trk_${t}`;
  const posts = [
    {
      citizen_id: null, reporter_contact: '+91-98200-44556',
      disaster_type: 'flood', severity_level: 'severe', lat: 13.0827, lng: 80.2707,
      description: 'Water rising rapidly in Nagar colony, ground-floor houses flooded up to 4 feet. Families stuck on rooftops.',
      affected_population: 180, status: 'active', confirmation_count: 12, token: token('nagar_flood'), is_quick_sos: 0, created: iso(-95),
    },
    {
      citizen_id: citizenId, reporter_contact: null,
      disaster_type: 'fire', severity_level: 'critical', lat: 13.0524, lng: 80.2745,
      description: 'Fire spreading through the textile godown near old bus stand. Thick smoke, possible gas cylinders in vicinity.',
      affected_population: 60, status: 'active', confirmation_count: 5, token: token('godown_fire'), is_quick_sos: 1, created: iso(-120),
    },
    {
      citizen_id: null, reporter_contact: 'priya@example.com',
      disaster_type: 'landslide', severity_level: 'moderate', lat: 11.1271, lng: 78.6569,
      description: 'Slope slipped over the highway shoulder; road partially blocked, no injuries reported yet.',
      affected_population: 20, status: 'active', confirmation_count: 3, token: token('road_landslide'), is_quick_sos: 0, created: iso(-300),
    },
    {
      citizen_id: null, reporter_contact: null,
      disaster_type: 'cyclone', severity_level: 'moderate', lat: 8.5241, lng: 76.9366,
      description: 'Roof sheets lifting off community hall, trees down along coastal road. Advised evacuation of low-lying area.',
      affected_population: 95, status: 'resolved', confirmation_count: 7, token: token('coastal_wind'), is_quick_sos: 0, created: iso(-1400),
    },
    {
      citizen_id: citizenId, reporter_contact: '+91-98400-99110',
      disaster_type: 'earthquake', severity_level: 'minor', lat: 10.9925, lng: 76.9611,
      description: 'Felt a light tremor, old wall cracked near the school compound. No injuries.',
      affected_population: 8, status: 'false_alarm', confirmation_count: 0, token: token('school_tremor'), is_quick_sos: 0, created: iso(-2500),
    },
  ];

  const postIds = [];
  for (const p of posts) {
    const { lastInsertRowid: pid } = await db.execute({
      sql: `INSERT INTO disaster_posts
        (citizen_id, reporter_contact, disaster_type, severity_level, location_lat, location_lng,
         description, media, affected_population, status, confirmation_count, tracking_token, is_quick_sos, created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      args: [p.citizen_id, p.reporter_contact, p.disaster_type, p.severity_level, p.lat, p.lng,
        p.description, toJSON([]), p.affected_population, p.status, p.confirmation_count, p.token, p.is_quick_sos, p.created],
    });
    postIds.push(pid);
  }

  // Disaster alerts for the two active posts
  const { lastInsertRowid: alert1 } = await db.execute({
    sql: 'INSERT INTO disaster_alerts (post_id, ngo_id, distance_km, status, sent_at, claimed_at) VALUES (?,?,?,?,?,?)',
    args: [postIds[0], ngo1, 2.3, 'claimed', iso(-90), iso(-80)],
  });
  const { lastInsertRowid: alert2 } = await db.execute({
    sql: 'INSERT INTO disaster_alerts (post_id, ngo_id, distance_km, status, sent_at, claimed_at) VALUES (?,?,?,?,?,?)',
    args: [postIds[0], ngo2, 1.1, 'viewed', iso(-89), null],
  });
  const { lastInsertRowid: alert3 } = await db.execute({
    sql: 'INSERT INTO disaster_alerts (post_id, ngo_id, distance_km, status, sent_at, claimed_at) VALUES (?,?,?,?,?,?)',
    args: [postIds[1], ngo2, 4.6, 'claimed', iso(-115), iso(-108)],
  });

  // Dispatches for the claimed alerts (incl. one completed for realism)
  await db.execute({
    sql: `INSERT INTO dispatches (alert_id, ngo_id, team_id, responder_name, responder_verification_token,
      route_data, eta_minutes, status, started_at, completed_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
    args: [alert1, ngo1, 1, 'Karthik Vel', 'res_verify_karthik01', toJSON({ waypoints: [], via: [] }), 12, 'en_route', iso(-78), null],
  });
  await db.execute({
    sql: `INSERT INTO dispatches (alert_id, ngo_id, team_id, responder_name, responder_verification_token,
      route_data, eta_minutes, status, started_at, completed_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
    args: [alert3, ngo2, 2, 'Naveen Raj', 'res_verify_naveen02', toJSON({ waypoints: [], via: [] }), 8, 'completed', iso(-112), iso(-70)],
  });

  // Team live status
  await db.execute({
    sql: 'INSERT INTO team_live_status (ngo_id, current_lat, current_lng, status, current_load, max_capacity, updated_at) VALUES (?,?,?,?,?,?,?)',
    args: [ngo1, 13.0827, 80.2707, 'en_route', 3, 6, iso(-5)],
  });

  // Victim triage records for the severe flood post
  await db.execute({
    sql: 'INSERT INTO victim_triage_records (post_id, victim_reference, severity, estimated_lat, estimated_lng, detected_at, assigned_team_id) VALUES (?,?,?,?,?,?,?)',
    args: [postIds[0], 'VIC-FL-001', 'critical', 13.0829, 80.2709, iso(-85), 1],
  });
  await db.execute({
    sql: 'INSERT INTO victim_triage_records (post_id, victim_reference, severity, estimated_lat, estimated_lng, detected_at, assigned_team_id) VALUES (?,?,?,?,?,?,?)',
    args: [postIds[0], 'VIC-FL-002', 'moderate', 13.0832, 80.2714, iso(-84), 1],
  });

  // Shelters
  await db.execute({
    sql: 'INSERT INTO shelters (name, location_lat, location_lng, capacity, current_occupancy, contact_phone, verified) VALUES (?,?,?,?,?,?,1)',
    args: ['Government Higher Secondary School Shelter', 13.0868, 80.2758, 500, 230, '+91-44-2440-1100'],
  });
  await db.execute({
    sql: 'INSERT INTO shelters (name, location_lat, location_lng, capacity, current_occupancy, contact_phone, verified) VALUES (?,?,?,?,?,?,1)',
    args: ['Anna Stadium Relief Camp', 13.0851, 80.2712, 1200, 640, '+91-44-2534-2211'],
  });

  // Emergency contacts for the flood post
  await db.execute({
    sql: 'INSERT INTO emergency_contacts (disaster_post_id, contact_name, contact_method, contact_value, notified_at) VALUES (?,?,?,?,?)',
    args: [postIds[0], 'Neighbourhood watch — Subramanian', 'phone', '+91-98200-44556', iso(-90)],
  });

  // Chat thread seeded for the flood incident
  await db.execute({
    sql: 'INSERT INTO chat_messages (conversation_id, sender_type, sender_id, message_text, attached_media, created_at) VALUES (?,?,?,?,?,?)',
    args: ['conv_flood_nagar', 'citizen', null, 'Please send help, water still rising in our street.', null, iso(-92)],
  });
  await db.execute({
    sql: 'INSERT INTO chat_messages (conversation_id, sender_type, sender_id, message_text, attached_media, created_at) VALUES (?,?,?,?,?,?)',
    args: ['conv_flood_nagar', 'ai_assistant', 'suraksha-ai', 'Team has been dispatched. Estimated arrival 12 minutes.', null, iso(-78)],
  });

  // Report confirmations
  const now = Date.now();
  for (let i = 0; i < 12; i++) {
    await db.execute({
      sql: 'INSERT INTO report_confirmations (post_id, confirmer_ip_or_session, created_at) VALUES (?,?,?)',
      args: [postIds[0], `session_demo_${i}`, new Date(now - i * 60000).toISOString()],
    });
  }

  // Audit log
  await db.execute({
    sql: 'INSERT INTO audit_log (entity_type, entity_id, action, actor_type, actor_id, notes, created_at) VALUES (?,?,?,?,?,?,?)',
    args: ['dispatch', postIds[0], 'team_dispatched', 'system', null, 'Auto-dispatched to nearest verified NGO', iso(-78)],
  });
  await db.execute({
    sql: 'INSERT INTO audit_log (entity_type, entity_id, action, actor_type, actor_id, notes, created_at) VALUES (?,?,?,?,?,?,?)',
    args: ['ngo_registration', ngo5, 'registration_created', 'system', null, 'Awaiting verification', iso(-10)],
  });
  await db.execute({
    sql: 'INSERT INTO audit_log (entity_type, entity_id, action, actor_type, actor_id, notes, created_at) VALUES (?,?,?,?,?,?,?)',
    args: ['disaster_post', postIds[2], 'report_verified', 'district_official', officialId, 'Marked moderate after field check', iso(-260)],
  });

  console.log('[seed] sample dataset inserted.');
  console.log('   District official login:  ' + (process.env.SEED_DISTRICT_EMAIL || 'dm.chennai@example.gov.in') + ' / ' + (process.env.SEED_DISTRICT_PASSWORD || 'official@123'));
  console.log('   NGO login:                operations@chennairapidrescue.org / ' + (process.env.SEED_NGO_PASSWORD || 'ngo@123'));
  process.exit(0);
}

main().catch((err) => {
  console.error('[seed] failed:', err);
  process.exit(1);
});
