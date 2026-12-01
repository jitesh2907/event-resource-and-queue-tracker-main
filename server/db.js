import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const IS_VERCEL = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);

const DATA_DIR = IS_VERCEL
  ? '/tmp/labpulse-data'
  : path.join(__dirname, '..', 'data');

export const UPLOADS_DIR = IS_VERCEL
  ? '/tmp/labpulse-uploads'
  : path.join(__dirname, '..', 'uploads');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const DB_PATH = path.join(DATA_DIR, 'labpulse.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'student',
      credits INTEGER NOT NULL DEFAULT 10,
      weekly_credits_cap INTEGER NOT NULL DEFAULT 10,
      reliability_score INTEGER NOT NULL DEFAULT 100,
      no_show_count INTEGER NOT NULL DEFAULT 0,
      completed_count INTEGER NOT NULL DEFAULT 0,
      max_advance_hours INTEGER NOT NULL DEFAULT 168,
      penalty_until INTEGER,
      telegram_handle TEXT,
      whatsapp_number TEXT,
      alerts_web_push INTEGER NOT NULL DEFAULT 1,
      alerts_telegram INTEGER NOT NULL DEFAULT 1,
      alerts_whatsapp INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS resources (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      model_group TEXT NOT NULL,
      category TEXT NOT NULL,
      location_name TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      geofence_radius_m INTEGER NOT NULL DEFAULT 40,
      totp_secret TEXT NOT NULL,
      nfc_tag_uid TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'available',
      maintenance_reason TEXT,
      runtime_hours REAL NOT NULL DEFAULT 0,
      consumable_name TEXT NOT NULL,
      consumable_used REAL NOT NULL DEFAULT 0,
      consumable_max REAL NOT NULL DEFAULT 100,
      alert_threshold_pct INTEGER NOT NULL DEFAULT 85,
      is_group_resource INTEGER NOT NULL DEFAULT 0,
      min_group_size INTEGER NOT NULL DEFAULT 1,
      max_group_size INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      resource_id TEXT NOT NULL REFERENCES resources(id),
      user_id TEXT NOT NULL REFERENCES users(id),
      start_time INTEGER NOT NULL,
      end_time INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'confirmed',
      check_in_method TEXT,
      check_in_time INTEGER,
      check_out_time INTEGER,
      geofence_distance_m REAL,
      extension_offered INTEGER NOT NULL DEFAULT 0,
      extended_count INTEGER NOT NULL DEFAULT 0,
      pre_condition_rating INTEGER,
      pre_condition_notes TEXT,
      pre_photo_url TEXT,
      post_condition_rating INTEGER,
      post_condition_notes TEXT,
      post_photo_url TEXT,
      is_group_booking INTEGER NOT NULL DEFAULT 0,
      required_quorum INTEGER NOT NULL DEFAULT 1,
      reminder_15m_sent INTEGER NOT NULL DEFAULT 0,
      forfeit_warning_8m_sent INTEGER NOT NULL DEFAULT 0,
      synced_from_offline INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS booking_members (
      id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id),
      role TEXT NOT NULL DEFAULT 'teammate',
      checked_in INTEGER NOT NULL DEFAULT 0,
      checked_in_time INTEGER,
      check_in_method TEXT,
      UNIQUE(booking_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS standby_queue (
      id TEXT PRIMARY KEY,
      resource_id TEXT NOT NULL REFERENCES resources(id),
      user_id TEXT NOT NULL REFERENCES users(id),
      position INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'waiting',
      offered_for_booking_id TEXT,
      offer_expires_at INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      action_type TEXT,
      action_payload TEXT,
      expires_at INTEGER,
      read INTEGER NOT NULL DEFAULT 0,
      resolved INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS alert_deliveries (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      channel TEXT NOT NULL,
      recipient TEXT NOT NULL,
      event_type TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'delivered',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS maintenance_logs (
      id TEXT PRIMARY KEY,
      resource_id TEXT NOT NULL REFERENCES resources(id),
      reported_by_user_id TEXT REFERENCES users(id),
      booking_id TEXT,
      severity TEXT NOT NULL DEFAULT 'critical',
      reason TEXT NOT NULL,
      photo_url TEXT,
      migrated_bookings_count INTEGER NOT NULL DEFAULT 0,
      migrated_queue_count INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      resolved_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS event_checkpoints (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      stage_order INTEGER NOT NULL,
      name TEXT NOT NULL,
      location_name TEXT NOT NULL,
      target_per_hour INTEGER NOT NULL DEFAULT 60,
      totp_secret TEXT NOT NULL,
      nfc_tag_uid TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS event_passport_scans (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      checkpoint_id TEXT NOT NULL REFERENCES event_checkpoints(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id),
      method TEXT NOT NULL DEFAULT 'qr_totp',
      scanned_at INTEGER NOT NULL,
      UNIQUE(checkpoint_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS occupancy_history (
      id TEXT PRIMARY KEY,
      resource_id TEXT NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
      hour_of_day INTEGER NOT NULL,
      avg_occupancy_pct INTEGER NOT NULL,
      sample_count INTEGER NOT NULL DEFAULT 14,
      UNIQUE(resource_id, hour_of_day)
    );
  `);
}

export function getSimulatedNow() {
  const row = db.prepare("SELECT value FROM app_meta WHERE key = 'clock_offset_ms'").get();
  const offset = row ? Number(row.value) || 0 : 0;
  return Date.now() + offset;
}

export function getClockOffsetMs() {
  const row = db.prepare("SELECT value FROM app_meta WHERE key = 'clock_offset_ms'").get();
  return row ? Number(row.value) || 0 : 0;
}

export function addClockOffsetMs(deltaMs) {
  const next = getClockOffsetMs() + deltaMs;
  db.prepare(
    "INSERT INTO app_meta (key, value) VALUES ('clock_offset_ms', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  ).run(String(next));
  return next;
}

export function resetClockOffset() {
  db.prepare(
    "INSERT INTO app_meta (key, value) VALUES ('clock_offset_ms', '0') ON CONFLICT(key) DO UPDATE SET value = '0'"
  ).run();
}

export function computeMaxAdvanceHours(reliabilityScore, credits) {
  if (reliabilityScore < 65 || credits <= 2) {
    return 2;
  }
  if (reliabilityScore < 80) {
    return 24;
  }
  return 168;
}

export function seedIfEmpty(force = false) {
  if (force) {
    db.exec(`
      DELETE FROM occupancy_history;
      DELETE FROM event_passport_scans;
      DELETE FROM event_checkpoints;
      DELETE FROM events;
      DELETE FROM alert_deliveries;
      DELETE FROM maintenance_logs;
      DELETE FROM notifications;
      DELETE FROM standby_queue;
      DELETE FROM booking_members;
      DELETE FROM bookings;
      DELETE FROM resources;
      DELETE FROM users;
      DELETE FROM app_meta;
    `);
  }

  const userCount = db.prepare('SELECT COUNT(*) AS cnt FROM users').get().cnt;
  if (userCount > 0) return;

  resetClockOffset();
  const now = Date.now();
  const MIN = 60 * 1000;
  const HOUR = 60 * MIN;

  const insertUser = db.prepare(`
    INSERT INTO users (
      id, name, email, role, credits, weekly_credits_cap, reliability_score,
      no_show_count, completed_count, max_advance_hours, penalty_until,
      telegram_handle, whatsapp_number, alerts_web_push, alerts_telegram, alerts_whatsapp
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 1)
  `);

  insertUser.run('usr-maya', 'Maya Lin', 'maya.lin@campus.edu', 'student', 9, 10, 96, 0, 18, 168, null, '@mayalin_lab', '+14155550101');
  insertUser.run('usr-alex', 'Alex Rivera', 'alex.rivera@campus.edu', 'student', 8, 10, 91, 1, 12, 168, null, '@arivera_eng', '+14155550102');
  insertUser.run('usr-sam', 'Sam Patel', 'sam.patel@campus.edu', 'student', 2, 10, 58, 4, 5, 2, now + 48 * HOUR, '@sampatel99', '+14155550103');
  insertUser.run('usr-priya', 'Priya Nair', 'priya.nair@campus.edu', 'student', 10, 10, 98, 0, 22, 168, null, '@priya_robotics', '+14155550104');
  insertUser.run('usr-elena', 'Dr. Elena Vance', 'elena.vance@campus.edu', 'admin', 10, 10, 100, 0, 34, 168, null, '@dr_vance_admin', '+14155550199');

  const insertResource = db.prepare(`
    INSERT INTO resources (
      id, name, model_group, category, location_name, lat, lng, geofence_radius_m,
      totp_secret, nfc_tag_uid, status, maintenance_reason,
      runtime_hours, consumable_name, consumable_used, consumable_max, alert_threshold_pct,
      is_group_resource, min_group_size, max_group_size
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertResource.run(
    'res-prusa-01', 'Prusa MK4 #01', 'prusa-mk4', '3D Printer', 'MakerLab Bay A',
    37.4275, -122.1697, 40,
    'SECRET_PRUSA_01_' + crypto.randomBytes(4).toString('hex'), 'NFC-MAKER-PRUSA-01',
    'in_use', null, 142.5, 'Hardened Nozzle (hrs)', 218.0, 250.0, 85, 0, 1, 1
  );

  insertResource.run(
    'res-prusa-02', 'Prusa MK4 #02 (Backup)', 'prusa-mk4', '3D Printer', 'MakerLab Bay A',
    37.42755, -122.16965, 40,
    'SECRET_PRUSA_02_' + crypto.randomBytes(4).toString('hex'), 'NFC-MAKER-PRUSA-02',
    'available', null, 64.0, 'Hardened Nozzle (hrs)', 64.0, 250.0, 85, 0, 1, 1
  );

  insertResource.run(
    'res-laser-01', 'Epilog Fusion Laser #01', 'epilog-laser', 'Laser Cutter', 'Fabrication Room 104',
    37.4278, -122.1692, 35,
    'SECRET_LASER_01_' + crypto.randomBytes(4).toString('hex'), 'NFC-FAB-LASER-01',
    'available', null, 742.0, 'CO2 Laser Tube (hrs)', 742.0, 800.0, 90, 0, 1, 1
  );

  insertResource.run(
    'res-scope-01', 'Rigol MSO5104 Oscilloscope #01', 'rigol-scope', 'Oscilloscope', 'Electronics Bench 3',
    37.4272, -122.1701, 45,
    'SECRET_SCOPE_01_' + crypto.randomBytes(4).toString('hex'), 'NFC-ELEC-SCOPE-01',
    'available', null, 310.0, 'Probe Calibration (hrs)', 190.0, 500.0, 85, 0, 1, 1
  );

  insertResource.run(
    'res-scope-02', 'Rigol MSO5104 Oscilloscope #02', 'rigol-scope', 'Oscilloscope', 'Electronics Bench 4',
    37.42722, -122.17008, 45,
    'SECRET_SCOPE_02_' + crypto.randomBytes(4).toString('hex'), 'NFC-ELEC-SCOPE-02',
    'available', null, 185.0, 'Probe Calibration (hrs)', 185.0, 500.0, 85, 0, 1, 1
  );

  insertResource.run(
    'res-gpu-01', 'RTX 5090 Simulation Rig #01', 'gpu-workstation', 'Workstation', 'Compute Pod B2',
    37.4276, -122.1699, 50,
    'SECRET_GPU_01_' + crypto.randomBytes(4).toString('hex'), 'NFC-POD-GPU-01',
    'available', null, 495.0, 'Thermal Service Cycle (hrs)', 412.0, 500.0, 85, 0, 1, 1
  );

  // Group / Team Split-Booking Resources
  insertResource.run(
    'res-room-204', 'Collab Study Room 204 (6-Person)', 'study-room-6p', 'Group Room', 'Basement Library L2',
    37.4274, -122.1695, 45,
    'SECRET_ROOM_204_' + crypto.randomBytes(4).toString('hex'), 'NFC-LIB-ROOM-204',
    'available', null, 120.0, 'Air Filter / AV Check (hrs)', 95.0, 300.0, 85, 1, 3, 6
  );

  insertResource.run(
    'res-room-205', 'Quiet Team Pod 205 (6-Person)', 'study-room-6p', 'Group Room', 'Basement Library L2',
    37.42742, -122.16952, 45,
    'SECRET_ROOM_205_' + crypto.randomBytes(4).toString('hex'), 'NFC-LIB-ROOM-205',
    'available', null, 42.0, 'Air Filter / AV Check (hrs)', 42.0, 300.0, 85, 1, 3, 6
  );

  const insertBooking = db.prepare(`
    INSERT INTO bookings (
      id, resource_id, user_id, start_time, end_time, status,
      check_in_method, check_in_time, geofence_distance_m,
      pre_condition_rating, pre_condition_notes, is_group_booking, required_quorum, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // 1) Active session on Prusa #01 ending in 8 minutes -> Smart Duration Extension
  insertBooking.run(
    'bkg-active-01', 'res-prusa-01', 'usr-maya', now - 52 * MIN, now + 8 * MIN, 'checked_in',
    'qr_totp', now - 50 * MIN, 11.4, 5, 'Build plate clean, PEI sheet intact.', 0, 1, now - 2 * HOUR
  );

  // 2) Confirmed booking on Laser #01 started 7 minutes ago -> triggers 8-min warning in 1m, 10-min forfeit in 3m
  insertBooking.run(
    'bkg-grace-01', 'res-laser-01', 'usr-sam', now - 7 * MIN, now + 53 * MIN, 'confirmed',
    null, null, null, null, null, 0, 1, now - 3 * HOUR
  );

  // 3) Upcoming confirmed booking for Maya on Oscilloscope #01 starting now (ready for QR/NFC check-in)
  insertBooking.run(
    'bkg-ready-01', 'res-scope-01', 'usr-maya', now - 2 * MIN, now + 58 * MIN, 'confirmed',
    null, null, null, null, null, 0, 1, now - 1 * HOUR
  );

  // 4) Upcoming booking starting in 13 minutes for Maya on GPU Rig -> triggers 15-min reminder alert!
  insertBooking.run(
    'bkg-rem-01', 'res-gpu-01', 'usr-maya', now + 13 * MIN, now + 73 * MIN, 'confirmed',
    null, null, null, null, null, 0, 1, now - 1 * HOUR
  );

  // 5) Future confirmed booking on Oscilloscope #01 later today (migrated if broken)
  insertBooking.run(
    'bkg-future-01', 'res-scope-01', 'usr-alex', now + 90 * MIN, now + 150 * MIN, 'confirmed',
    null, null, null, null, null, 0, 1, now - 1 * HOUR
  );

  // 6) Active Group Split-Booking on Study Room 204 (Maya + Alex + Priya = 3 members, quorum = 2)
  // Maya has scanned in (1/3); 1 more teammate (Alex or Priya) needed for 50% quorum!
  insertBooking.run(
    'bkg-group-01', 'res-room-204', 'usr-maya', now - 1 * MIN, now + 89 * MIN, 'group_pending',
    'qr_totp', now - 1 * MIN, 8.2, 5, 'Whiteboard markers present.', 1, 2, now - 40 * MIN
  );

  const insertMember = db.prepare(`
    INSERT INTO booking_members (id, booking_id, user_id, role, checked_in, checked_in_time, check_in_method)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insertMember.run('bm-1', 'bkg-group-01', 'usr-maya', 'organizer', 1, now - 1 * MIN, 'qr_totp');
  insertMember.run('bm-2', 'bkg-group-01', 'usr-alex', 'teammate', 0, null, null);
  insertMember.run('bm-3', 'bkg-group-01', 'usr-priya', 'teammate', 0, null, null);

  // Standby Queue
  const insertQueue = db.prepare(`
    INSERT INTO standby_queue (id, resource_id, user_id, position, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertQueue.run('q-laser-01', 'res-laser-01', 'usr-alex', 1, 'waiting', now - 15 * MIN);
  insertQueue.run('q-laser-02', 'res-laser-01', 'usr-maya', 2, 'waiting', now - 10 * MIN);
  insertQueue.run('q-scope-01', 'res-scope-01', 'usr-sam', 1, 'waiting', now - 5 * MIN);

  // Initial Predictive Maintenance Alert
  db.prepare(`
    INSERT INTO notifications (id, user_id, type, title, body, action_type, action_payload, read, resolved, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?)
  `).run(
    'notif-seed-laser',
    'usr-elena',
    'predictive_maintenance',
    'Predictive Maintenance Alert: Epilog Fusion Laser #01',
    'CO2 Laser Tube has reached 742 / 800 hrs (93% of rated lifespan). Schedule tube inspection before failure.',
    'view_resource',
    JSON.stringify({ resourceId: 'res-laser-01' }),
    now - 20 * MIN
  );

  // Event & Multi-Stage Passport (Registration -> Lunch -> Swag -> Judging Table)
  db.prepare(`
    INSERT INTO events (id, name, description, active, created_at)
    VALUES (?, ?, ?, 1, ?)
  `).run(
    'evt-hackfest-2026',
    'Campus HackFest 2026',
    'Multi-stage event passport linking Registration, Lunch, Swag, and Judging stations with live bottleneck analytics.',
    now - 4 * HOUR
  );

  const insertCheckpoint = db.prepare(`
    INSERT INTO event_checkpoints (id, event_id, stage_order, name, location_name, target_per_hour, totp_secret, nfc_tag_uid)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertCheckpoint.run('cp-reg', 'evt-hackfest-2026', 1, 'Registration Desk', 'Main Atrium Gate', 120, 'EVT_REG_SECRET_01', 'NFC-EVT-REG-01');
  insertCheckpoint.run('cp-lunch', 'evt-hackfest-2026', 2, 'Lunch Catering', 'Cafeteria North', 45, 'EVT_LUNCH_SECRET_02', 'NFC-EVT-LUNCH-02');
  insertCheckpoint.run('cp-swag', 'evt-hackfest-2026', 3, 'Swag Booth', 'Hall B Mezzanine', 90, 'EVT_SWAG_SECRET_03', 'NFC-EVT-SWAG-03');
  insertCheckpoint.run('cp-judge', 'evt-hackfest-2026', 4, 'Judging Table', 'Innovation Arena', 60, 'EVT_JUDGE_SECRET_04', 'NFC-EVT-JUDGE-04');

  // Seed passport scans showing a realistic Lunch bottleneck (4 checked into Reg, only 1 cleared Lunch!)
  const insertScan = db.prepare(`
    INSERT INTO event_passport_scans (id, event_id, checkpoint_id, user_id, method, scanned_at)
    VALUES (?, 'evt-hackfest-2026', ?, ?, ?, ?)
  `);
  insertScan.run('ps-1', 'cp-reg', 'usr-maya', 'qr_totp', now - 90 * MIN);
  insertScan.run('ps-2', 'cp-reg', 'usr-alex', 'nfc_tap', now - 85 * MIN);
  insertScan.run('ps-3', 'cp-reg', 'usr-sam', 'qr_totp', now - 75 * MIN);
  insertScan.run('ps-4', 'cp-reg', 'usr-priya', 'qr_totp', now - 70 * MIN);
  insertScan.run('ps-5', 'cp-lunch', 'usr-priya', 'qr_totp', now - 35 * MIN);
  insertScan.run('ps-6', 'cp-swag', 'usr-priya', 'nfc_tap', now - 15 * MIN);

  // Seed 24-hour historical occupancy profiles for Best Time to Visit Recommender
  const insertHist = db.prepare(`
    INSERT INTO occupancy_history (id, resource_id, hour_of_day, avg_occupancy_pct, sample_count)
    VALUES (?, ?, ?, ?, 14)
  `);
  const allResources = db.prepare('SELECT id FROM resources').all();
  for (const r of allResources) {
    const isQuietBackup = r.id.includes('02') || r.id.includes('205');
    for (let h = 0; h < 24; h++) {
      let base = 15;
      if (h >= 9 && h <= 11) base = 55;
      else if (h >= 12 && h <= 13) base = 28; // lunch dip
      else if (h >= 14 && h <= 17) base = 88; // afternoon peak
      else if (h >= 18 && h <= 21) base = 62;
      else if (h < 7 || h > 22) base = 8;

      if (isQuietBackup) base = Math.max(5, Math.round(base * 0.45));
      insertHist.run(`occ-${r.id}-${h}`, r.id, h, Math.min(98, base));
    }
  }
}
