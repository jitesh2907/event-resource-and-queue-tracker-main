import crypto from 'node:crypto';
import { db, getSimulatedNow, computeMaxAdvanceHours } from './db.js';
import { dispatchMultiChannelAlert } from './alerts.js';

const MIN = 60 * 1000;
const HOUR = 60 * MIN;

export function runPredictiveMaintenanceCheck(now = getSimulatedNow()) {
  const resources = db.prepare('SELECT * FROM resources').all();
  const admins = db.prepare("SELECT id FROM users WHERE role = 'admin'").all();

  for (const res of resources) {
    if (res.consumable_max <= 0) continue;
    const pct = Math.round((res.consumable_used / res.consumable_max) * 100);
    if (pct >= res.alert_threshold_pct) {
      for (const admin of admins) {
        const existing = db
          .prepare(
            `SELECT id FROM notifications
             WHERE user_id = ? AND type = 'predictive_maintenance' AND resolved = 0
             AND action_payload LIKE ?`
          )
          .get(admin.id, `%${res.id}%`);
        if (!existing) {
          db.prepare(
            `INSERT INTO notifications (id, user_id, type, title, body, action_type, action_payload, read, resolved, created_at)
             VALUES (?, ?, 'predictive_maintenance', ?, ?, 'view_resource', ?, 0, 0, ?)`
          ).run(
            'notif-' + crypto.randomUUID().slice(0, 8),
            admin.id,
            `Predictive Maintenance: ${res.name}`,
            `${res.consumable_name} is at ${res.consumable_used.toFixed(1)} / ${res.consumable_max} (${pct}% ≥ ${res.alert_threshold_pct}% threshold). Schedule preventive service.`,
            JSON.stringify({ resourceId: res.id }),
            now
          );
        }
      }
    }
  }
}

export function offerStandbyToNext(resourceId, bookingId, slotEndTime, now = getSimulatedNow()) {
  if (slotEndTime - now < 10 * MIN) return null;

  const nextInQueue = db
    .prepare(
      `SELECT sq.*, u.name AS user_name
       FROM standby_queue sq
       JOIN users u ON u.id = sq.user_id
       WHERE sq.resource_id = ? AND sq.status = 'waiting'
       ORDER BY sq.position ASC, sq.created_at ASC
       LIMIT 1`
    )
    .get(resourceId);

  if (!nextInQueue) return null;

  const resource = db.prepare('SELECT * FROM resources WHERE id = ?').get(resourceId);
  if (!resource || resource.status === 'maintenance' || resource.status === 'frozen') return null;

  const expiresAt = now + 5 * MIN;

  db.prepare(
    `UPDATE standby_queue
     SET status = 'offered', offered_for_booking_id = ?, offer_expires_at = ?
     WHERE id = ?`
  ).run(bookingId, expiresAt, nextInQueue.id);

  dispatchMultiChannelAlert({
    userId: nextInQueue.user_id,
    type: 'standby_offer',
    title: `Standby Auto-Claim Open: ${resource.name}`,
    body: `Waitlisted spot opened! You are #${nextInQueue.position} in standby. Tap within 5 minutes to claim this slot immediately.`,
    actionType: 'claim_standby',
    actionPayload: {
      queueId: nextInQueue.id,
      resourceId: resource.id,
      bookingId,
      endTime: slotEndTime,
    },
    expiresAt,
    now,
  });

  return nextInQueue;
}

export function runAutomationTick() {
  const now = getSimulatedNow();
  const events = [];

  // 0a. 15-minute pre-slot reminder via Web Push, Telegram & WhatsApp
  const upcoming15m = db
    .prepare(
      `SELECT b.*, r.name AS resource_name, r.location_name
       FROM bookings b
       JOIN resources r ON r.id = b.resource_id
       WHERE b.status IN ('confirmed', 'group_pending')
         AND b.reminder_15m_sent = 0
         AND b.start_time > ?
         AND b.start_time - ? <= ?`
    )
    .all(now, now, 15 * MIN);

  for (const bkg of upcoming15m) {
    db.prepare('UPDATE bookings SET reminder_15m_sent = 1 WHERE id = ?').run(bkg.id);
    const mins = Math.max(1, Math.ceil((bkg.start_time - now) / MIN));
    dispatchMultiChannelAlert({
      userId: bkg.user_id,
      type: 'reminder_15m',
      title: `15-Min Slot Reminder: ${bkg.resource_name}`,
      body: `Your reservation at ${bkg.location_name} starts in ${mins}m. Bring your QR/NFC pass (or check in offline via PWA Wallet).`,
      actionType: 'view_resource',
      actionPayload: { resourceId: bkg.resource_id, bookingId: bkg.id },
      now,
    });
    events.push({ type: 'reminder_15m_sent', bookingId: bkg.id });
  }

  // 0b. 8-minute "About to Forfeit" warning (2 minutes left in 10-min grace window!)
  const warning8m = db
    .prepare(
      `SELECT b.*, r.name AS resource_name
       FROM bookings b
       JOIN resources r ON r.id = b.resource_id
       WHERE b.status IN ('confirmed', 'group_pending')
         AND b.forfeit_warning_8m_sent = 0
         AND ? >= b.start_time + ?
         AND ? < b.start_time + ?`
    )
    .all(now, 8 * MIN, now, 10 * MIN);

  for (const bkg of warning8m) {
    db.prepare('UPDATE bookings SET forfeit_warning_8m_sent = 1 WHERE id = ?').run(bkg.id);
    const body = bkg.is_group_booking
      ? `Only 2 minutes left to reach 50% group check-in quorum (${bkg.required_quorum} teammates) before ${bkg.resource_name} is forfeited to standby!`
      : `8 minutes elapsed since start time! Check in via QR/NFC within 2 minutes or your ${bkg.resource_name} slot will auto-forfeit.`;

    dispatchMultiChannelAlert({
      userId: bkg.user_id,
      type: 'forfeit_warning_8m',
      title: `About to Forfeit (2m Left): ${bkg.resource_name}`,
      body,
      actionType: 'view_resource',
      actionPayload: { resourceId: bkg.resource_id, bookingId: bkg.id },
      expiresAt: bkg.start_time + 10 * MIN,
      now,
    });
    events.push({ type: 'forfeit_warning_8m_sent', bookingId: bkg.id });
  }

  // 1. Check 10-minute grace window expirations (includes confirmed & group_pending quorum failures!)
  const graceExpired = db
    .prepare(
      `SELECT b.*, r.name AS resource_name
       FROM bookings b
       JOIN resources r ON r.id = b.resource_id
       WHERE b.status IN ('confirmed', 'group_pending') AND ? >= b.start_time + ?`
    )
    .all(now, 10 * MIN);

  for (const bkg of graceExpired) {
    db.prepare("UPDATE bookings SET status = 'no_show' WHERE id = ?").run(bkg.id);

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(bkg.user_id);
    if (user) {
      const newCredits = Math.max(0, user.credits - 2);
      const newScore = Math.max(10, user.reliability_score - 15);
      const newNoShows = user.no_show_count + 1;
      const newMaxAdvance = computeMaxAdvanceHours(newScore, newCredits);
      const penaltyUntil = newMaxAdvance <= 2 ? now + 48 * HOUR : user.penalty_until;

      db.prepare(
        `UPDATE users
         SET credits = ?, reliability_score = ?, no_show_count = ?, max_advance_hours = ?, penalty_until = ?
         WHERE id = ?`
      ).run(newCredits, newScore, newNoShows, newMaxAdvance, penaltyUntil, user.id);

      const penaltyReason = bkg.is_group_booking
        ? `Group failed 50% check-in quorum within 10 minutes.`
        : `Missed the 10-minute grace window.`;

      dispatchMultiChannelAlert({
        userId: user.id,
        type: 'no_show_penalty',
        title: `No-Show Penalty on ${bkg.resource_name}`,
        body: `${penaltyReason} -2 booking credits (${newCredits} left), reliability ${newScore}%. Advance window capped to ${newMaxAdvance}h.`,
        now,
      });
    }

    const offered = offerStandbyToNext(bkg.resource_id, bkg.id, bkg.end_time, now);
    events.push({
      type: 'grace_expired_no_show',
      bookingId: bkg.id,
      offeredTo: offered ? offered.user_id : null,
    });
  }

  // 2. Check expired 5-minute standby offers and cascade
  const expiredOffers = db
    .prepare(
      `SELECT sq.*, b.end_time AS booking_end_time
       FROM standby_queue sq
       LEFT JOIN bookings b ON b.id = sq.offered_for_booking_id
       WHERE sq.status = 'offered' AND sq.offer_expires_at IS NOT NULL AND ? > sq.offer_expires_at`
    )
    .all(now);

  for (const offer of expiredOffers) {
    db.prepare("UPDATE standby_queue SET status = 'expired' WHERE id = ?").run(offer.id);
    db.prepare(
      `UPDATE notifications SET resolved = 1
       WHERE user_id = ? AND type = 'standby_offer' AND resolved = 0 AND action_payload LIKE ?`
    ).run(offer.user_id, `%${offer.id}%`);

    const slotEnd = offer.booking_end_time || now + 45 * MIN;
    const nextOffered = offerStandbyToNext(offer.resource_id, offer.offered_for_booking_id, slotEnd, now);
    events.push({
      type: 'standby_offer_cascaded',
      expiredQueueId: offer.id,
      offeredTo: nextOffered ? nextOffered.user_id : null,
    });
  }

  // 3. Smart Duration Extension: active session ending in <=10 min and next slot free
  const endingSoon = db
    .prepare(
      `SELECT b.*, r.name AS resource_name, r.status AS resource_status
       FROM bookings b
       JOIN resources r ON r.id = b.resource_id
       WHERE b.status = 'checked_in'
         AND b.extension_offered = 0
         AND b.end_time > ?
         AND b.end_time - ? <= ?`
    )
    .all(now, now, 10 * MIN);

  for (const bkg of endingSoon) {
    if (bkg.resource_status === 'maintenance' || bkg.resource_status === 'frozen') continue;

    const extEnd = bkg.end_time + 30 * MIN;
    const conflict = db
      .prepare(
        `SELECT id FROM bookings
         WHERE resource_id = ?
           AND id != ?
           AND status IN ('confirmed', 'group_pending', 'checked_in')
           AND start_time < ? AND end_time > ?`
      )
      .get(bkg.resource_id, bkg.id, extEnd, bkg.end_time);

    if (!conflict) {
      db.prepare('UPDATE bookings SET extension_offered = 1 WHERE id = ?').run(bkg.id);
      const minsLeft = Math.max(1, Math.ceil((bkg.end_time - now) / MIN));
      dispatchMultiChannelAlert({
        userId: bkg.user_id,
        type: 'extension_offer',
        title: `Session Ending in ${minsLeft}m: ${bkg.resource_name}`,
        body: `Nobody has booked the next slot. Tap "+30 min Extension" to keep working without re-booking.`,
        actionType: 'extend_30m',
        actionPayload: { bookingId: bkg.id, resourceId: bkg.resource_id },
        expiresAt: bkg.end_time,
        now,
      });
      events.push({ type: 'extension_offered', bookingId: bkg.id });
    }
  }

  // 4. Predictive maintenance meter check
  runPredictiveMaintenanceCheck(now);

  return events;
}
