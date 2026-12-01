# LabPulse — Event Resource & Queue Tracker

Smart lab equipment, study-room, and multi-stage event operations platform built with **React + Vite + Tailwind CSS**, **Express**, and **Node.js `node:sqlite`**. Ready for local development and serverless deployment on **Vercel**.

## Features

1. **Anti-Spoofing & Hardware-Free Verification**
   - **Rotating Dynamic QR Codes (30s TOTP)**: Desk kiosk screen refreshes HMAC-SHA256 QR payloads every 30 seconds; stale photos are rejected.
   - **Geofenced Check-In Validation**: Haversine GPS radius enforcement (35–50m) before permitting check-in.
   - **Web NFC Tap-to-Claim Fallback**: Supports `NDEFReader` NFC desk tags with desktop simulation fallback.

2. **Smart Fairness & Queue Automation**
   - **Dynamic Standby Auto-Claim**: 10-minute grace window expiration triggers a 5-minute push claim offer to Standby #1 and cascades if missed.
   - **Reputation & Fair-Use Credit System**: No-shows deduct credits & reliability and cap advance booking windows (2h vs 7 days).
   - **Smart Duration Extension**: One-tap `+30 min` extension push when a session ends within 10 minutes and the next slot is free.

3. **Equipment Health & Maintenance Workflows**
   - **Pre/Post-Session Condition Checklist & Photo Proof**: Ratings, notes, and image uploads per session.
   - **One-Tap Report Broken / Maintenance Mode**: Freezes unit, shifts upcoming bookings & standby queues to identical backup units, and alerts admins.
   - **Consumables & Usage Meter Tracking**: Tracks runtime hours & consumable life with predictive maintenance alerts.

4. **Event & Multi-Resource Intelligence**
   - **Multi-Stage Event Passport / Checkpoints**: Linked QR/NFC stations (`Registration → Lunch → Swag → Judging Table`) with live bottleneck analytics.
   - **Group / Team Split-Booking**: Tag 2–4 teammates on group study rooms/benches; requires ≥50% group scan-in quorum within 10 minutes.
   - **Smart "Best Time to Visit" Recommender**: Uses historical hourly occupancy to suggest quiet windows and open backup rooms.

5. **Offline-First PWA & Instant Notifications**
   - **Offline QR Pass Wallet**: Service Worker + local wallet caching for zero-signal basement labs, auto-syncing queued check-ins when reconnected.
   - **Web Push, WhatsApp & Telegram Alerts**: 15-minute pre-slot reminders, 8-minute "about to forfeit" warnings, and waitlist-open alerts.

---

## Local Development

```bash
npm install
npm run dev
```

- Frontend (Vite): `http://localhost:5173`
- Backend API (Express): `http://localhost:3001`

---

## Push to Git & Deploy to Vercel

1. **Initialize & Push to GitHub/GitLab/Bitbucket**:
   ```bash
   git init
   git add .
   git commit -m "Initial commit: LabPulse Event Resource & Queue Tracker"
   git branch -M main
   git remote add origin <YOUR_REPO_URL>
   git push -u origin main
   ```

2. **Deploy on Vercel**:
   - Import the repository in the Vercel dashboard (Framework Preset: **Vite**).
   - Vercel automatically reads [vercel.json](./vercel.json):
     - Builds the frontend to `dist/` via `npm run build`
     - Routes `/api/*` and `/uploads/*` to the serverless Express entrypoint [api/index.js](./api/index.js)
     - Uses `/tmp/labpulse-data` and `/tmp/labpulse-uploads` automatically when `VERCEL=1`.
   - *(Optional)* Add environment variables from `.env.example` in Vercel Project Settings (`OFFLINE_PASS_SECRET`, `TELEGRAM_BOT_TOKEN`, `WHATSAPP_WEBHOOK_URL`).

> **Note on Serverless Persistence**: On Vercel, SQLite in `/tmp` is ephemeral across cold starts (auto-seeded on each cold start). For durable multi-region persistence in production, swap the storage layer in `server/db.js` to Turso/LibSQL or Vercel Postgres.
