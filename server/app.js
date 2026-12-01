import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  db,
  IS_VERCEL,
  UPLOADS_DIR,
  initSchema,
  seedIfEmpty,
  getSimulatedNow,
  getClockOffsetMs,
  addClockOffsetMs,
  computeMaxAdvanceHours,
} from './db.js';
import { generateRotatingToken, verifyRotatingToken } from './totp.js';
import { validateGeofence } from './geo.js';
import { runAutomationTick, runPredictiveMaintenanceCheck } from './scheduler.js';
import { dispatchMultiChannelAlert } from './alerts.js';

const MIN = 60 * 1000;
const HOUR = 60 * MIN;

initSchema();
seedIfEmpty(false);

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use('/uploads', express.static(UPLOADS_DIR));

function saveBase64Photo(dataUrl, prefix = 'cond') {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
    return null;
  }
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/);
  if (!match) return null;
  const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
  const filename = `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  const filepath = path.join(UPLOADS_DIR, filename);
  fs.writeFileSync(filepath, Buffer.from(match[2], 'base64'));
  return `/uploads/${filename}`;
}

function generateOfflinePassSignature(bookingId, userId, resourceId) {
  const secret = process.env.OFFLINE_PASS_SECRET || 'LABPULSE_OFFLINE_WALLET_KEY_2026';
  return crypto
    .createHmac('sha256', secret)
    .update(`${bookingId}:${userId}:${resourceId}`)
    .digest('hex')
    .slice(0, 16)
    .toUpperCase();
}

function computeEventDashboard(now) {
  const events = db.prepare('SELECT * FROM events WHERE active = 1 ORDER BY created_at DESC').all();
  const totalParticipants = db.prepare("SELECT COUNT(*) AS cnt FROM users WHERE role = 'student'").get().cnt || 1;

  return events.map((evt) => {
    const checkpoints = db
      .prepare('SELECT * FROM event_checkpoints WHERE event_id = ? ORDER BY stage_order ASC')
      .all(evt.id);

    const scans = db
      .prepare(
        `SELECT eps.*, u.name AS user_name
         FROM event_passport_scans eps
         JOIN users u ON u.id = eps.user_id
         WHERE eps.event_id = ?
         ORDER BY eps.scanned_at DESC`
      )
      .all(evt.id);

    let prevCount = totalParticipants;
    const enrichedCheckpoints = checkpoints.map((cp, idx) => {
      const cpScans = scans.filter((s) => s.checkpoint_id === cp.id);
      const count = cpScans.length;
      const conversionFromPrevPct = prevCount > 0 ? Math.round((count / prevCount) * 100) : 0;
      const recentScansLastHour = cpScans.filter((s) => now - s.scanned_at <= HOUR).length;
      const waitingFromPrev = idx > 0 ? Math.max(0, prevCount - count) : 0;
      // Bottleneck score: high drop-off from previous stage + low throughput target
      const isBottleneck = idx > 0 && waitingFromPrev >= 2 && conversionFromPrevPct <= 45;
      prevCount = count;

      return {
        ...cp,
        scanCount: count,
        recentScansLastHour,
        conversionFromPrevPct,
        waitingFromPrev,
        isBottleneck,
      };
    });

    return {
      ...evt,
      checkpoints: enrichedCheckpoints,
      scans,
    };
  });
}

function computeRecommendations(resourceId, now) {
  const target = db.prepare('SELECT * FROM resources WHERE id = ?').get(resourceId);
  if (!target) return null;

  const currentHour = new Date(now).getHours();
  const historyRows = db
    .prepare('SELECT * FROM occupancy_history WHERE resource_id = ? ORDER BY hour_of_day ASC')
    .all(resourceId);

  // Best time windows in next 12 hours
  const windows = [];
  for (let offset = 1; offset <= 12; offset++) {
    const h = (currentHour + offset) % 24;
    const row = historyRows.find((r) => r.hour_of_day === h);
    const loadPct = row ? row.avg_occupancy_pct : 35;
    windows.push({
      hour: h,
      label: `${String(h).padStart(2, '0')}:00–${String((h + 1) % 24).padStart(2, '0')}:00`,
      hoursAhead: offset,
      avgOccupancyPct: loadPct,
      tag: loadPct <= 30 ? 'Quiet Window' : loadPct <= 60 ? 'Moderate' : 'Peak Traffic',
    });
  }

  const bestTimeWindows = [...windows]
    .sort((a, b) => a.avgOccupancyPct - b.avgOccupancyPct)
    .slice(0, 4);

  // Alternative quiet rooms/units currently available
  const candidates = db
    .prepare(
      `SELECT r.*, oh.avg_occupancy_pct AS current_hour_load
       FROM resources r
       LEFT JOIN occupancy_history oh ON oh.resource_id = r.id AND oh.hour_of_day = ?
       WHERE r.id != ? AND r.status = 'available'
       ORDER BY CASE WHEN r.category = ? THEN 0 ELSE 1 END, COALESCE(oh.avg_occupancy_pct, 50) ASC`
    )
    .all(currentHour, resourceId, target.category);

  const quietAlternatives = candidates.slice(0, 3).map((c) => ({
    id: c.id,
    name: c.name,
    category: c.category,
    locationName: c.location_name,
    sameCategory: c.category === target.category,
    currentHourLoadPct: c.current_hour_load ?? 25,
    isGroupResource: Boolean(c.is_group_resource),
  }));

  return {
    resourceId: target.id,
    resourceName: target.name,
    currentHour,
    currentHourLoadPct: historyRows.find((r) => r.hour_of_day === currentHour)?.avg_occupancy_pct ?? 50,
    bestTimeWindows,
    quietAlternatives,
    hourlyCurve: historyRows,
  };
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, now: getSimulatedNow(), isVercel: IS_VERCEL });
});

app.get('/api/state', (req, res) => {
  runAutomationTick();
  const now = getSimulatedNow();
  const userId = req.query.userId || null;

  const users = db.prepare('SELECT * FROM users ORDER BY role DESC, name ASC').all();
  const resources = db.prepare('SELECT * FROM resources ORDER BY is_group_resource ASC, category, name').all();
  const rawBookings = db
    .prepare(
      `SELECT b.*, u.name AS user_name, u.email AS user_email, r.name AS resource_name, r.category AS resource_category, r.location_name, r.is_group_resource
       FROM bookings b
       JOIN users u ON u.id = b.user_id
       JOIN resources r ON r.id = b.resource_id
       ORDER BY b.start_time DESC`
    )
    .all();

  const allMembers = db
    .prepare(
      `SELECT bm.*, u.name AS user_name, u.email AS user_email
       FROM booking_members bm
       JOIN users u ON u.id = bm.user_id`
    )
    .all();

  const bookings = rawBookings.map((b) => {
    const members = allMembers.filter((m) => m.booking_id === b.id);
    const checkedInMembersCount = members.filter((m) => m.checked_in === 1).length;
    return {
      ...b,
      members,
      checkedInMembersCount,
      offlinePassSignature: generateOfflinePassSignature(b.id, b.user_id, b.resource_id),
    };
  });

  const standbyQueue = db
    .prepare(
      `SELECT sq.*, u.name AS user_name, u.reliability_score, r.name AS resource_name
       FROM standby_queue sq
       JOIN users u ON u.id = sq.user_id
       JOIN resources r ON r.id = sq.resource_id
       WHERE sq.status IN ('waiting', 'offered')
       ORDER BY sq.resource_id, sq.position ASC, sq.created_at ASC`
    )
    .all();

  const notifications = userId
    ? db
        .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 40')
        .all(userId)
    : db.prepare('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 60').all();

  const alertDeliveries = userId
    ? db
        .prepare('SELECT * FROM alert_deliveries WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
        .all(userId)
    : db.prepare('SELECT * FROM alert_deliveries ORDER BY created_at DESC LIMIT 40').all();

  const maintenanceLogs = db
    .prepare(
      `SELECT ml.*, r.name AS resource_name, u.name AS reporter_name
       FROM maintenance_logs ml
       JOIN resources r ON r.id = ml.resource_id
       LEFT JOIN users u ON u.id = ml.reported_by_user_id
       ORDER BY ml.created_at DESC LIMIT 30`
    )
    .all();

  const currentHour = new Date(now).getHours();
  const occNowRows = db
    .prepare('SELECT resource_id, avg_occupancy_pct FROM occupancy_history WHERE hour_of_day = ?')
    .all(currentHour);
  const occMap = new Map(occNowRows.map((o) => [o.resource_id, o.avg_occupancy_pct]));

  const enrichedResources = resources.map((r) => {
    const activeBooking = bookings.find(
      (b) => b.resource_id === r.id && (b.status === 'checked_in' || b.status === 'group_pending')
    );
    const upcomingBookings = bookings.filter(
      (b) => b.resource_id === r.id && b.status === 'confirmed'
    );
    const queue = standbyQueue.filter((q) => q.resource_id === r.id);
    const consumablePct =
      r.consumable_max > 0 ? Math.round((r.consumable_used / r.consumable_max) * 100) : 0;

    return {
      ...r,
      activeBooking: activeBooking || null,
      upcomingCount: upcomingBookings.length,
      queueCount: queue.length,
      consumablePct,
      needsMaintenanceAlert: consumablePct >= r.alert_threshold_pct,
      historicalLoadNowPct: occMap.get(r.id) ?? 30,
    };
  });

  const events = computeEventDashboard(now);

  res.json({
    now,
    realNow: Date.now(),
    clockOffsetMs: getClockOffsetMs(),
    isVercel: IS_VERCEL,
    users,
    resources: enrichedResources,
    bookings,
    standbyQueue,
    notifications,
    alertDeliveries,
    maintenanceLogs,
    events,
  });
});

// Best Time to Visit & Quiet Room Recommender
app.get('/api/recommendations', (req, res) => {
  const resourceId = req.query.resourceId;
  if (!resourceId) return res.status(400).json({ error: 'resourceId query parameter is required' });
  const rec = computeRecommendations(resourceId, getSimulatedNow());
  if (!rec) return res.status(404).json({ error: 'Resource not found' });
  res.json(rec);
});

// Kiosk rotating TOTP QR endpoint
app.get('/api/kiosk/:resourceId/totp', (req, res) => {
  const resource = db.prepare('SELECT * FROM resources WHERE id = ?').get(req.params.resourceId);
  if (!resource) {
    return res.status(404).json({ error: 'Resource not found' });
  }
  const totp = generateRotatingToken(resource, Date.now());
  res.json({
    ...totp,
    resourceName: resource.name,
    locationName: resource.location_name,
    nfcTagUid: resource.nfc_tag_uid,
    geofenceRadiusM: resource.geofence_radius_m,
    lat: resource.lat,
    lng: resource.lng,
    status: resource.status,
  });
});

// Event Checkpoint Kiosk rotating QR
app.get('/api/events/:eventId/kiosk/:checkpointId', (req, res) => {
  const cp = db
    .prepare('SELECT * FROM event_checkpoints WHERE id = ? AND event_id = ?')
    .get(req.params.checkpointId, req.params.eventId);
  if (!cp) return res.status(404).json({ error: 'Checkpoint not found' });
  const totp = generateRotatingToken(cp, Date.now());
  res.json({
    ...totp,
    checkpointName: cp.name,
    locationName: cp.location_name,
    nfcTagUid: cp.nfc_tag_uid,
    stageOrder: cp.stage_order,
  });
});

// Scan Event Checkpoint (Multi-Stage Event Passport)
app.post('/api/events/:eventId/scan', (req, res) => {
  const now = getSimulatedNow();
  const { checkpointId, userId, method = 'qr_totp', token, nfcTagUid } = req.body;

  const cp = db
    .prepare('SELECT * FROM event_checkpoints WHERE id = ? AND event_id = ?')
    .get(checkpointId, req.params.eventId);
  if (!cp) return res.status(404).json({ error: 'Event checkpoint not found' });

  if (method === 'qr_totp') {
    const check = verifyRotatingToken(cp, token, Date.now());
    if (!check.valid) return res.status(403).json({ error: check.reason });
  } else if (method === 'nfc_tap') {
    if (nfcTagUid !== cp.nfc_tag_uid) {
      return res.status(403).json({ error: `NFC mismatch. Expected ${cp.nfc_tag_uid}` });
    }
  }

  const existing = db
    .prepare('SELECT id FROM event_passport_scans WHERE checkpoint_id = ? AND user_id = ?')
    .get(checkpointId, userId);
  if (existing) {
    return res.status(409).json({ error: 'You have already stamped this passport checkpoint!' });
  }

  const id = 'ps-' + crypto.randomUUID().slice(0, 8);
  db.prepare(
    `INSERT INTO event_passport_scans (id, event_id, checkpoint_id, user_id, method, scanned_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, req.params.eventId, checkpointId, userId, method, now);

  res.status(201).json({ ok: true, id, checkpointName: cp.name });
});

// Create Booking (single or Group Split-Booking with 2-4 tagged teammates)
app.post('/api/bookings', (req, res) => {
  const now = getSimulatedNow();
  const {
    resourceId,
    userId,
    startOffsetMinutes = 0,
    durationMinutes = 60,
    teammateIds = [],
  } = req.body;

  const resource = db.prepare('SELECT * FROM resources WHERE id = ?').get(resourceId);
  if (!resource) return res.status(404).json({ error: 'Resource not found' });
  if (resource.status === 'maintenance' || resource.status === 'frozen') {
    return res.status(409).json({
      error: `Bookings frozen: ${resource.name} is currently in Maintenance Mode (${resource.maintenance_reason || 'hardware fault'}).`,
    });
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) return res.status(404).json({ error: 'User not found' });
  if (user.credits < 1) {
    return res.status(403).json({
      error: `Insufficient weekly booking credits (${user.credits}/${user.weekly_credits_cap}).`,
    });
  }

  const uniqueTeammates = [...new Set((teammateIds || []).filter((id) => id && id !== userId))];
  const isGroup = resource.is_group_resource === 1;
  const totalGroupSize = 1 + uniqueTeammates.length;

  if (isGroup) {
    if (uniqueTeammates.length < 2 || uniqueTeammates.length > 4) {
      return res.status(400).json({
        error: `Group Split-Booking requires tagging 2–4 teammates (at least 50% must scan in so individuals can't hoard ${resource.max_group_size}-person rooms).`,
      });
    }
  }

  const startTime = now + Number(startOffsetMinutes) * MIN;
  const endTime = startTime + Number(durationMinutes) * MIN;

  const advanceHours = (startTime - now) / HOUR;
  if (advanceHours > user.max_advance_hours) {
    return res.status(403).json({
      error: `Reputation booking cap active: your reliability score (${user.reliability_score}%) limits advance bookings to ${user.max_advance_hours} hours ahead. Requested: ${advanceHours.toFixed(1)}h ahead.`,
    });
  }

  const conflict = db
    .prepare(
      `SELECT id FROM bookings
       WHERE resource_id = ? AND status IN ('confirmed', 'group_pending', 'checked_in')
         AND start_time < ? AND end_time > ?`
    )
    .get(resourceId, endTime, startTime);

  if (conflict) {
    const rec = computeRecommendations(resourceId, now);
    return res.status(409).json({
      error: 'Time slot overlaps an existing booking. Join Standby or try a recommended quiet slot!',
      recommendations: rec,
    });
  }

  const id = 'bkg-' + crypto.randomUUID().slice(0, 8);
  const requiredQuorum = isGroup ? Math.ceil(totalGroupSize * 0.5) : 1;

  db.prepare(
    `INSERT INTO bookings (
      id, resource_id, user_id, start_time, end_time, status,
      is_group_booking, required_quorum, created_at
    ) VALUES (?, ?, ?, ?, ?, 'confirmed', ?, ?, ?)`
  ).run(id, resourceId, userId, startTime, endTime, isGroup ? 1 : 0, requiredQuorum, now);

  if (isGroup) {
    const insertMember = db.prepare(
      `INSERT INTO booking_members (id, booking_id, user_id, role, checked_in)
       VALUES (?, ?, ?, ?, 0)`
    );
    insertMember.run('bm-' + crypto.randomUUID().slice(0, 8), id, userId, 'organizer');
    for (const tmId of uniqueTeammates) {
      insertMember.run('bm-' + crypto.randomUUID().slice(0, 8), id, tmId, 'teammate');
      dispatchMultiChannelAlert({
        userId: tmId,
        type: 'info',
        title: `Tagged in Group Booking: ${resource.name}`,
        body: `${user.name} tagged you in a split-booking (${requiredQuorum}/${totalGroupSize} teammates must scan in to unlock).`,
        actionType: 'view_resource',
        actionPayload: { resourceId },
        now,
      });
    }
  }

  db.prepare('UPDATE users SET credits = MAX(0, credits - 1) WHERE id = ?').run(userId);

  const created = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
  res.status(201).json({ booking: created, requiredQuorum, totalGroupSize });
});

function performCheckIn({
  bookingId,
  resource,
  userId,
  method,
  geoDistance,
  preConditionRating,
  preConditionNotes,
  prePhotoUrl,
  now,
  syncedFromOffline = 0,
}) {
  // Locate booking where user is either organizer or tagged group member
  let booking = bookingId
    ? db
        .prepare("SELECT * FROM bookings WHERE id = ? AND status IN ('confirmed', 'group_pending')")
        .get(bookingId)
    : db
        .prepare(
          `SELECT b.* FROM bookings b
           LEFT JOIN booking_members bm ON bm.booking_id = b.id
           WHERE b.resource_id = ?
             AND b.status IN ('confirmed', 'group_pending')
             AND (b.user_id = ? OR bm.user_id = ?)
           ORDER BY b.start_time ASC LIMIT 1`
        )
        .get(resource.id, userId, userId);

  if (!booking) {
    return { error: 'No active confirmed or group-pending booking found for this user on this unit.', status: 404 };
  }

  if (now < booking.start_time - 15 * MIN) {
    return { error: 'Too early to check in (opens 15 minutes before start time).', status: 400 };
  }

  const busy = db
    .prepare("SELECT id FROM bookings WHERE resource_id = ? AND status = 'checked_in' AND id != ?")
    .get(resource.id, booking.id);
  if (busy) {
    return { error: `${resource.name} currently has another active session.`, status: 409 };
  }

  if (booking.is_group_booking) {
    const member = db
      .prepare('SELECT * FROM booking_members WHERE booking_id = ? AND user_id = ?')
      .get(booking.id, userId);

    if (!member) {
      return { error: 'You are not a tagged member of this group split-booking.', status: 403 };
    }
    if (member.checked_in === 1) {
      return { error: 'You have already scanned in for this group booking.', status: 409 };
    }

    db.prepare(
      'UPDATE booking_members SET checked_in = 1, checked_in_time = ?, check_in_method = ? WHERE id = ?'
    ).run(now, method, member.id);

    const checkedCount = db
      .prepare('SELECT COUNT(*) AS cnt FROM booking_members WHERE booking_id = ? AND checked_in = 1')
      .get(booking.id).cnt;

    const totalCount = db
      .prepare('SELECT COUNT(*) AS cnt FROM booking_members WHERE booking_id = ?')
      .get(booking.id).cnt;

    const quorumMet = checkedCount >= booking.required_quorum;
    const nextStatus = quorumMet ? 'checked_in' : 'group_pending';

    db.prepare(
      `UPDATE bookings
       SET status = ?,
           check_in_method = COALESCE(check_in_method, ?),
           check_in_time = COALESCE(check_in_time, ?),
           geofence_distance_m = COALESCE(geofence_distance_m, ?),
           pre_condition_rating = COALESCE(pre_condition_rating, ?),
           pre_condition_notes = COALESCE(pre_condition_notes, ?),
           pre_photo_url = COALESCE(pre_photo_url, ?),
           synced_from_offline = MAX(synced_from_offline, ?)
       WHERE id = ?`
    ).run(
      nextStatus,
      method,
      now,
      geoDistance,
      Number(preConditionRating) || 5,
      preConditionNotes || 'Group member check-in.',
      prePhotoUrl,
      syncedFromOffline,
      booking.id
    );

    if (quorumMet) {
      db.prepare("UPDATE resources SET status = 'in_use' WHERE id = ?").run(resource.id);
    }

    return {
      ok: true,
      groupPending: !quorumMet,
      checkedCount,
      totalCount,
      requiredQuorum: booking.required_quorum,
      booking: db.prepare('SELECT * FROM bookings WHERE id = ?').get(booking.id),
    };
  }

  // Standard solo booking check-in
  db.prepare(
    `UPDATE bookings
     SET status = 'checked_in',
         check_in_method = ?,
         check_in_time = ?,
         geofence_distance_m = ?,
         pre_condition_rating = ?,
         pre_condition_notes = ?,
         pre_photo_url = ?,
         synced_from_offline = ?
     WHERE id = ?`
  ).run(
    method,
    now,
    geoDistance,
    Number(preConditionRating) || 5,
    preConditionNotes || 'Checked in in normal operating condition.',
    prePhotoUrl,
    syncedFromOffline,
    booking.id
  );

  db.prepare("UPDATE resources SET status = 'in_use' WHERE id = ?").run(resource.id);

  return {
    ok: true,
    groupPending: false,
    booking: db.prepare('SELECT * FROM bookings WHERE id = ?').get(booking.id),
  };
}

// Online Check-In (Rotating 30s QR or NFC Tap + Geofence + Pre-Session Checklist)
app.post('/api/checkin', (req, res) => {
  const now = getSimulatedNow();
  const {
    bookingId,
    resourceId,
    userId,
    method = 'qr_totp',
    token,
    nfcTagUid,
    lat,
    lng,
    preConditionRating = 5,
    preConditionNotes = '',
    prePhotoBase64 = null,
  } = req.body;

  const resource = db.prepare('SELECT * FROM resources WHERE id = ?').get(resourceId);
  if (!resource) return res.status(404).json({ error: 'Resource not found' });
  if (resource.status === 'maintenance' || resource.status === 'frozen') {
    return res.status(409).json({ error: `${resource.name} is frozen for maintenance.` });
  }

  const geo = validateGeofence(resource, lat, lng);
  if (!geo.allowed) {
    return res.status(403).json({ error: geo.reason, code: 'GEOFENCE_VIOLATION', geo });
  }

  if (method === 'qr_totp') {
    const totpCheck = verifyRotatingToken(resource, token, Date.now());
    if (!totpCheck.valid) {
      return res.status(403).json({ error: totpCheck.reason, code: 'INVALID_ROTATING_QR' });
    }
  } else if (method === 'nfc_tap') {
    if (!nfcTagUid || nfcTagUid.trim() !== resource.nfc_tag_uid) {
      return res.status(403).json({
        error: `NFC tag mismatch. Expected ${resource.nfc_tag_uid}, got "${nfcTagUid || 'none'}".`,
        code: 'INVALID_NFC_TAG',
      });
    }
  } else {
    return res.status(400).json({ error: 'Unsupported check-in method' });
  }

  const prePhotoUrl = saveBase64Photo(prePhotoBase64, 'pre');
  const result = performCheckIn({
    bookingId,
    resource,
    userId,
    method,
    geoDistance: geo.distanceMeters,
    preConditionRating,
    preConditionNotes,
    prePhotoUrl,
    now,
  });

  if (result.error) {
    return res.status(result.status || 400).json({ error: result.error });
  }

  res.json({ ...result, method, geo, prePhotoUrl });
});

// Sync Offline QR Pass Wallet Check-Ins (captured in basement labs with zero signal)
app.post('/api/checkin/sync-offline', (req, res) => {
  const { logs = [] } = req.body;
  if (!Array.isArray(logs)) return res.status(400).json({ error: 'logs array required' });

  const results = [];
  for (const item of logs) {
    const resource = db.prepare('SELECT * FROM resources WHERE id = ?').get(item.resourceId);
    if (!resource) {
      results.push({ id: item.id, ok: false, error: 'Resource not found' });
      continue;
    }

    const expectedSig = generateOfflinePassSignature(item.bookingId, item.userId, item.resourceId);
    if (item.offlinePassSignature && item.offlinePassSignature !== expectedSig) {
      results.push({ id: item.id, ok: false, error: 'Invalid cached offline pass signature' });
      continue;
    }

    const geo = validateGeofence(resource, item.lat ?? resource.lat, item.lng ?? resource.lng);
    if (!geo.allowed) {
      results.push({ id: item.id, ok: false, error: geo.reason });
      continue;
    }

    const resItem = performCheckIn({
      bookingId: item.bookingId,
      resource,
      userId: item.userId,
      method: item.method || 'offline_wallet_qr',
      geoDistance: geo.distanceMeters,
      preConditionRating: item.preConditionRating || 5,
      preConditionNotes: item.preConditionNotes || 'Synced from Offline PWA Pass Wallet',
      prePhotoUrl: null,
      now: item.capturedAt || getSimulatedNow(),
      syncedFromOffline: 1,
    });

    results.push({ id: item.id, ...resItem });
  }

  res.json({ ok: true, syncedCount: results.filter((r) => r.ok).length, results });
});

// Check-out with Post-Session Condition Checklist, Photo Proof & Consumable Usage Metering
app.post('/api/checkout', (req, res) => {
  const now = getSimulatedNow();
  const {
    bookingId,
    method = 'app',
    nfcTagUid,
    postConditionRating,
    postConditionNotes = '',
    postPhotoBase64 = null,
    consumableDelta = 0,
    reportBroken = false,
  } = req.body;

  const booking = db
    .prepare("SELECT * FROM bookings WHERE id = ? AND status = 'checked_in'")
    .get(bookingId);
  if (!booking) {
    return res.status(404).json({ error: 'Active checked-in session not found' });
  }

  const resource = db.prepare('SELECT * FROM resources WHERE id = ?').get(booking.resource_id);

  if (method === 'nfc_tap' && nfcTagUid !== resource.nfc_tag_uid) {
    return res.status(403).json({ error: 'NFC tag UID does not match this unit' });
  }

  if (!postConditionRating || Number(postConditionRating) < 1 || Number(postConditionRating) > 5) {
    return res.status(400).json({ error: 'Post-session condition rating (1-5) is required' });
  }

  const postPhotoUrl = saveBase64Photo(postPhotoBase64, 'post');
  const elapsedHours = Math.max(0.25, (now - (booking.check_in_time || booking.start_time)) / HOUR);
  const roundedHours = Math.round(elapsedHours * 100) / 100;
  const extraConsumable = Number(consumableDelta) > 0 ? Number(consumableDelta) : roundedHours;

  db.prepare(
    `UPDATE bookings
     SET status = 'completed',
         check_out_time = ?,
         post_condition_rating = ?,
         post_condition_notes = ?,
         post_photo_url = ?
     WHERE id = ?`
  ).run(
    now,
    Number(postConditionRating),
    postConditionNotes || 'Checked out cleanly.',
    postPhotoUrl,
    booking.id
  );

  const newRuntime = Math.round((resource.runtime_hours + roundedHours) * 10) / 10;
  const newConsumable = Math.round((resource.consumable_used + extraConsumable) * 10) / 10;

  db.prepare(
    `UPDATE resources
     SET status = ?, runtime_hours = ?, consumable_used = ?
     WHERE id = ?`
  ).run(reportBroken ? 'maintenance' : 'available', newRuntime, newConsumable, resource.id);

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(booking.user_id);
  if (user) {
    const newScore = Math.min(100, user.reliability_score + 2);
    const creditReward = newScore >= 85 ? 1 : 0;
    const newCredits = Math.min(user.weekly_credits_cap, user.credits + creditReward);
    const newMaxAdvance = computeMaxAdvanceHours(newScore, newCredits);
    db.prepare(
      `UPDATE users
       SET reliability_score = ?, credits = ?, completed_count = completed_count + 1, max_advance_hours = ?
       WHERE id = ?`
    ).run(newScore, newCredits, newMaxAdvance, user.id);
  }

  db.prepare(
    "UPDATE notifications SET resolved = 1 WHERE action_type = 'extend_30m' AND action_payload LIKE ?"
  ).run(`%${booking.id}%`);

  if (reportBroken || Number(postConditionRating) <= 2) {
    triggerMaintenanceFlow(
      resource.id,
      booking.user_id,
      booking.id,
      postConditionNotes || `Post-session inspection rated ${postConditionRating}/5`,
      postPhotoUrl,
      now
    );
  }

  runPredictiveMaintenanceCheck(now);

  res.json({
    ok: true,
    elapsedHours: roundedHours,
    postPhotoUrl,
    newRuntime,
    newConsumable,
  });
});

// Join standby queue
app.post('/api/standby/join', (req, res) => {
  const now = getSimulatedNow();
  const { resourceId, userId } = req.body;

  const resource = db.prepare('SELECT * FROM resources WHERE id = ?').get(resourceId);
  if (!resource) return res.status(404).json({ error: 'Resource not found' });
  if (resource.status === 'maintenance' || resource.status === 'frozen') {
    return res.status(409).json({ error: `${resource.name} is in Maintenance Mode.` });
  }

  const existing = db
    .prepare(
      "SELECT id FROM standby_queue WHERE resource_id = ? AND user_id = ? AND status IN ('waiting', 'offered')"
    )
    .get(resourceId, userId);
  if (existing) {
    return res.status(409).json({ error: 'You are already in the standby queue for this unit.' });
  }

  const maxPosRow = db
    .prepare(
      "SELECT COALESCE(MAX(position), 0) AS max_pos FROM standby_queue WHERE resource_id = ? AND status IN ('waiting', 'offered')"
    )
    .get(resourceId);

  const id = 'q-' + crypto.randomUUID().slice(0, 8);
  const position = (maxPosRow?.max_pos || 0) + 1;

  db.prepare(
    `INSERT INTO standby_queue (id, resource_id, user_id, position, status, created_at)
     VALUES (?, ?, ?, ?, 'waiting', ?)`
  ).run(id, resourceId, userId, position, now);

  res.status(201).json({ id, position });
});

// Claim offered standby slot
app.post('/api/standby/claim', (req, res) => {
  const now = getSimulatedNow();
  const { queueId, notificationId } = req.body;

  const entry = db.prepare('SELECT * FROM standby_queue WHERE id = ?').get(queueId);
  if (!entry || entry.status !== 'offered') {
    return res.status(409).json({ error: 'Standby offer is no longer active or already claimed.' });
  }
  if (entry.offer_expires_at && now > entry.offer_expires_at) {
    return res.status(410).json({ error: '5-minute claim window has expired.' });
  }

  const origBooking = entry.offered_for_booking_id
    ? db.prepare('SELECT * FROM bookings WHERE id = ?').get(entry.offered_for_booking_id)
    : null;
  const endTime = origBooking && origBooking.end_time > now + 15 * MIN ? origBooking.end_time : now + 45 * MIN;

  const bookingId = 'bkg-' + crypto.randomUUID().slice(0, 8);
  db.prepare(
    `INSERT INTO bookings (id, resource_id, user_id, start_time, end_time, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'confirmed', ?)`
  ).run(bookingId, entry.resource_id, entry.user_id, now, endTime, now);

  db.prepare("UPDATE standby_queue SET status = 'claimed' WHERE id = ?").run(queueId);
  if (notificationId) {
    db.prepare('UPDATE notifications SET resolved = 1, read = 1 WHERE id = ?').run(notificationId);
  } else {
    db.prepare(
      "UPDATE notifications SET resolved = 1, read = 1 WHERE action_type = 'claim_standby' AND action_payload LIKE ?"
    ).run(`%${queueId}%`);
  }

  res.json({
    ok: true,
    bookingId,
    message: 'Slot claimed! Tap NFC or scan the rotating QR at the kiosk within 10 minutes to check in.',
  });
});

// Smart Duration Extension (+30 min)
app.post('/api/bookings/:id/extend', (req, res) => {
  const { notificationId } = req.body || {};
  const booking = db
    .prepare("SELECT * FROM bookings WHERE id = ? AND status = 'checked_in'")
    .get(req.params.id);

  if (!booking) {
    return res.status(404).json({ error: 'Active checked-in booking not found' });
  }

  const newEndTime = booking.end_time + 30 * MIN;
  const conflict = db
    .prepare(
      `SELECT id FROM bookings
       WHERE resource_id = ? AND id != ? AND status IN ('confirmed', 'group_pending', 'checked_in')
         AND start_time < ? AND end_time > ?`
    )
    .get(booking.resource_id, booking.id, newEndTime, booking.end_time);

  if (conflict) {
    return res.status(409).json({ error: 'Cannot extend: another booking was just placed for the next slot.' });
  }

  db.prepare(
    'UPDATE bookings SET end_time = ?, extended_count = extended_count + 1, extension_offered = 0 WHERE id = ?'
  ).run(newEndTime, booking.id);

  if (notificationId) {
    db.prepare('UPDATE notifications SET resolved = 1, read = 1 WHERE id = ?').run(notificationId);
  } else {
    db.prepare(
      "UPDATE notifications SET resolved = 1, read = 1 WHERE action_type = 'extend_30m' AND action_payload LIKE ?"
    ).run(`%${booking.id}%`);
  }

  res.json({ ok: true, newEndTime });
});

function triggerMaintenanceFlow(resourceId, reporterUserId, bookingId, reason, photoUrl, now) {
  const resource = db.prepare('SELECT * FROM resources WHERE id = ?').get(resourceId);
  if (!resource) return null;

  db.prepare(
    "UPDATE resources SET status = 'maintenance', maintenance_reason = ? WHERE id = ?"
  ).run(reason, resourceId);

  const backup = db
    .prepare(
      `SELECT * FROM resources
       WHERE model_group = ? AND id != ? AND status IN ('available', 'in_use')
       ORDER BY CASE WHEN status = 'available' THEN 0 ELSE 1 END, runtime_hours ASC
       LIMIT 1`
    )
    .get(resource.model_group, resourceId);

  let migratedBookingsCount = 0;
  let migratedQueueCount = 0;

  const futureBookings = db
    .prepare("SELECT * FROM bookings WHERE resource_id = ? AND status IN ('confirmed', 'group_pending')")
    .all(resourceId);

  for (const bkg of futureBookings) {
    let migrated = false;
    if (backup) {
      const conflict = db
        .prepare(
          `SELECT id FROM bookings
           WHERE resource_id = ? AND status IN ('confirmed', 'group_pending', 'checked_in')
             AND start_time < ? AND end_time > ?`
        )
        .get(backup.id, bkg.end_time, bkg.start_time);

      if (!conflict) {
        db.prepare('UPDATE bookings SET resource_id = ? WHERE id = ?').run(backup.id, bkg.id);
        migrated = true;
        migratedBookingsCount++;
        dispatchMultiChannelAlert({
          userId: bkg.user_id,
          type: 'booking_migrated',
          title: 'Booking Auto-Moved to Backup Unit',
          body: `${resource.name} entered Maintenance Mode ("${reason}"). Your reservation was automatically shifted to identical backup ${backup.name} (${backup.location_name}).`,
          actionType: 'view_resource',
          actionPayload: { resourceId: backup.id },
          now,
        });
      }
    }

    if (!migrated) {
      db.prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ?").run(bkg.id);
      db.prepare('UPDATE users SET credits = MIN(weekly_credits_cap, credits + 1) WHERE id = ?').run(
        bkg.user_id
      );
      dispatchMultiChannelAlert({
        userId: bkg.user_id,
        type: 'booking_migrated',
        title: 'Booking Cancelled & Credit Refunded',
        body: `${resource.name} entered Maintenance Mode and no open backup slot was available. Your booking credit has been refunded.`,
        now,
      });
    }
  }

  const queuedUsers = db
    .prepare("SELECT * FROM standby_queue WHERE resource_id = ? AND status IN ('waiting', 'offered')")
    .all(resourceId);

  for (const q of queuedUsers) {
    if (backup) {
      const maxPos = db
        .prepare(
          "SELECT COALESCE(MAX(position), 0) AS max_pos FROM standby_queue WHERE resource_id = ? AND status IN ('waiting', 'offered')"
        )
        .get(backup.id).max_pos;

      db.prepare(
        "UPDATE standby_queue SET resource_id = ?, position = ?, status = 'waiting', offer_expires_at = NULL WHERE id = ?"
      ).run(backup.id, maxPos + 1, q.id);
      migratedQueueCount++;

      dispatchMultiChannelAlert({
        userId: q.user_id,
        type: 'booking_migrated',
        title: `Standby Queue Shifted to ${backup.name}`,
        body: `${resource.name} was flagged broken. You were automatically moved to standby #${maxPos + 1} on identical unit ${backup.name}.`,
        actionType: 'view_resource',
        actionPayload: { resourceId: backup.id },
        now,
      });
    } else {
      db.prepare("UPDATE standby_queue SET status = 'cancelled' WHERE id = ?").run(q.id);
    }
  }

  const logId = 'mnt-' + crypto.randomUUID().slice(0, 8);
  db.prepare(
    `INSERT INTO maintenance_logs (
      id, resource_id, reported_by_user_id, booking_id, severity, reason, photo_url,
      migrated_bookings_count, migrated_queue_count, created_at
    ) VALUES (?, ?, ?, ?, 'critical', ?, ?, ?, ?, ?)`
  ).run(
    logId,
    resourceId,
    reporterUserId || null,
    bookingId || null,
    reason,
    photoUrl || null,
    migratedBookingsCount,
    migratedQueueCount,
    now
  );

  const admins = db.prepare("SELECT id FROM users WHERE role = 'admin'").all();
  for (const admin of admins) {
    dispatchMultiChannelAlert({
      userId: admin.id,
      type: 'maintenance_alert',
      title: `URGENT: ${resource.name} Flagged Broken`,
      body: `Reason: "${reason}". Future bookings frozen. ${migratedBookingsCount} booking(s) and ${migratedQueueCount} standby user(s) shifted to ${backup ? backup.name : 'no available backup'}.`,
      actionType: 'view_resource',
      actionPayload: { resourceId },
      now,
    });
  }

  return { logId, backup, migratedBookingsCount, migratedQueueCount };
}

// One-Tap "Report Broken / Maintenance Mode"
app.post('/api/resources/:id/report-broken', (req, res) => {
  const now = getSimulatedNow();
  const { userId, bookingId, reason = 'Hardware fault reported via one-tap flag', photoBase64 } = req.body;
  const resource = db.prepare('SELECT * FROM resources WHERE id = ?').get(req.params.id);
  if (!resource) return res.status(404).json({ error: 'Resource not found' });

  const photoUrl = saveBase64Photo(photoBase64, 'fault');

  if (bookingId) {
    db.prepare(
      "UPDATE bookings SET status = 'completed', check_out_time = ?, post_condition_rating = 1, post_condition_notes = ?, post_photo_url = ? WHERE id = ? AND status = 'checked_in'"
    ).run(now, `Reported Broken: ${reason}`, photoUrl, bookingId);
  }

  const result = triggerMaintenanceFlow(req.params.id, userId, bookingId, reason, photoUrl, now);
  res.json({ ok: true, ...result });
});

app.post('/api/resources/:id/resolve-maintenance', (req, res) => {
  const now = getSimulatedNow();
  const { resetConsumable = false } = req.body || {};
  const resource = db.prepare('SELECT * FROM resources WHERE id = ?').get(req.params.id);
  if (!resource) return res.status(404).json({ error: 'Resource not found' });

  db.prepare(
    `UPDATE resources
     SET status = 'available',
         maintenance_reason = NULL,
         consumable_used = CASE WHEN ? = 1 THEN 0 ELSE consumable_used END
     WHERE id = ?`
  ).run(resetConsumable ? 1 : 0, resource.id);

  db.prepare(
    `UPDATE maintenance_logs SET severity = 'resolved', resolved_at = ? WHERE resource_id = ? AND resolved_at IS NULL`
  ).run(now, resource.id);

  db.prepare(
    `UPDATE notifications SET resolved = 1 WHERE type IN ('maintenance_alert', 'predictive_maintenance') AND action_payload LIKE ?`
  ).run(`%${resource.id}%`);

  res.json({ ok: true });
});

app.post('/api/resources/:id/meter', (req, res) => {
  const now = getSimulatedNow();
  const { addRuntimeHours = 0, addConsumableUnits = 0 } = req.body;
  const resource = db.prepare('SELECT * FROM resources WHERE id = ?').get(req.params.id);
  if (!resource) return res.status(404).json({ error: 'Resource not found' });

  const nextRuntime = Math.round((resource.runtime_hours + Number(addRuntimeHours)) * 10) / 10;
  const nextConsumable = Math.round((resource.consumable_used + Number(addConsumableUnits)) * 10) / 10;

  db.prepare('UPDATE resources SET runtime_hours = ?, consumable_used = ? WHERE id = ?').run(
    nextRuntime,
    nextConsumable,
    resource.id
  );

  runPredictiveMaintenanceCheck(now);
  res.json({ ok: true, runtimeHours: nextRuntime, consumableUsed: nextConsumable });
});

// Update multi-channel alert preferences & optionally trigger test ping
app.post('/api/users/:id/alert-preferences', (req, res) => {
  const {
    telegramHandle,
    whatsappNumber,
    alertsWebPush = true,
    alertsTelegram = true,
    alertsWhatsapp = true,
    sendTest = false,
  } = req.body;

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  db.prepare(
    `UPDATE users
     SET telegram_handle = ?, whatsapp_number = ?,
         alerts_web_push = ?, alerts_telegram = ?, alerts_whatsapp = ?
     WHERE id = ?`
  ).run(
    telegramHandle ?? user.telegram_handle,
    whatsappNumber ?? user.whatsapp_number,
    alertsWebPush ? 1 : 0,
    alertsTelegram ? 1 : 0,
    alertsWhatsapp ? 1 : 0,
    user.id
  );

  if (sendTest) {
    dispatchMultiChannelAlert({
      userId: user.id,
      type: 'test_alert',
      title: 'Test Multi-Channel Alert',
      body: 'Web Push, Telegram & WhatsApp channels are active for slot reminders & 8-min forfeit warnings.',
      now: getSimulatedNow(),
    });
  }

  res.json({ ok: true, user: db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) });
});

app.post('/api/notifications/:id/read', (req, res) => {
  db.prepare('UPDATE notifications SET read = 1 WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

app.post('/api/demo/advance-time', (req, res) => {
  const minutes = Number(req.body?.minutes || 5);
  addClockOffsetMs(minutes * MIN);
  const events = runAutomationTick();
  res.json({ ok: true, now: getSimulatedNow(), events });
});

app.post('/api/demo/reset', (_req, res) => {
  seedIfEmpty(true);
  res.json({ ok: true, now: getSimulatedNow() });
});

export default app;
