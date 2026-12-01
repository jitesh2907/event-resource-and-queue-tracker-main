import crypto from 'node:crypto';
import { db, getSimulatedNow } from './db.js';

/**
 * Dispatches multi-channel alerts (Web Push notification row + WhatsApp / Telegram logs).
 * Optionally calls live Telegram Bot API / WhatsApp Webhook when env vars are configured.
 */
export function dispatchMultiChannelAlert({
  userId,
  type,
  title,
  body,
  actionType = null,
  actionPayload = null,
  expiresAt = null,
  now = getSimulatedNow(),
}) {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) return;

  // 1. In-app / Web Push notification record
  if (user.alerts_web_push) {
    db.prepare(
      `INSERT INTO notifications (id, user_id, type, title, body, action_type, action_payload, expires_at, read, resolved, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)`
    ).run(
      'notif-' + crypto.randomUUID().slice(0, 8),
      userId,
      type,
      title,
      body,
      actionType,
      actionPayload ? JSON.stringify(actionPayload) : null,
      expiresAt,
      now
    );
  }

  const formattedMsg = `[${title}] ${body}`;

  // 2. Telegram Alert
  if (user.alerts_telegram && user.telegram_handle) {
    db.prepare(
      `INSERT INTO alert_deliveries (id, user_id, channel, recipient, event_type, message, status, created_at)
       VALUES (?, ?, 'telegram', ?, ?, ?, ?, ?)`
    ).run(
      'alrt-' + crypto.randomUUID().slice(0, 8),
      userId,
      user.telegram_handle,
      type,
      formattedMsg,
      process.env.TELEGRAM_BOT_TOKEN ? 'sent_live' : 'simulated_delivered',
      now
    );

    if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_DEFAULT_CHAT_ID) {
      fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: process.env.TELEGRAM_DEFAULT_CHAT_ID,
          text: `${user.telegram_handle}: ${formattedMsg}`,
        }),
      }).catch(() => {});
    }
  }

  // 3. WhatsApp Alert
  if (user.alerts_whatsapp && user.whatsapp_number) {
    db.prepare(
      `INSERT INTO alert_deliveries (id, user_id, channel, recipient, event_type, message, status, created_at)
       VALUES (?, ?, 'whatsapp', ?, ?, ?, ?, ?)`
    ).run(
      'alrt-' + crypto.randomUUID().slice(0, 8),
      userId,
      user.whatsapp_number,
      type,
      formattedMsg,
      process.env.WHATSAPP_WEBHOOK_URL ? 'sent_live' : 'simulated_delivered',
      now
    );

    if (process.env.WHATSAPP_WEBHOOK_URL) {
      fetch(process.env.WHATSAPP_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: user.whatsapp_number,
          eventType: type,
          message: formattedMsg,
        }),
      }).catch(() => {});
    }
  }
}
