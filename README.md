<div align="center">

# LabPulse — Event Resource & Queue Tracker

**Anti-Spoofing Verification • Smart Queue Fairness • Equipment Health • Event Passports • Offline PWA**

[![Live Demo on Vercel](https://img.shields.io/badge/Live_Demo-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://event-resource-and-queue-tracker-ma.vercel.app/)
[![GitHub Repo](https://img.shields.io/badge/GitHub-jitesh2907-181717?style=for-the-badge&logo=github)](https://github.com/jitesh2907/event-resource-and-queue-tracker-main)
![Node.js 22](https://img.shields.io/badge/Node.js-22.x_SQLite-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![React + Vite](https://img.shields.io/badge/React_19-Vite_+_Tailwind-61DAFB?style=for-the-badge&logo=react&logoColor=black)

### 🌐 Live App & API: [https://event-resource-and-queue-tracker-ma.vercel.app/](https://event-resource-and-queue-tracker-ma.vercel.app/)

</div>

---

## System Architecture

```mermaid
flowchart LR
    subgraph Client["Offline-First PWA (React + Vite + Tailwind)"]
        UI["Operations & Kiosk UI"]
        SW["Service Worker + Local Wallet Cache"]
        GPS["Geolocation & Web NFC"]
    end

    subgraph Edge["Vercel / Express Runtime"]
        API["Express REST API (/api/*)"]
        TOTP["30s HMAC-TOTP & Haversine Geofence"]
        SCHED["Fairness & Automation Engine"]
        REC["Occupancy & Bottleneck Analytics"]
    end

    subgraph Storage["Data & Channels"]
        DB[("SQLite (node:sqlite)")]
        MEDIA[("Condition Photo Proofs")]
        PUSH["Web Push / Telegram / WhatsApp"]
    end

    UI <--> SW
    UI --> GPS
    SW <-->|"/api/* + Offline Sync"| API
    API --> TOTP
    API --> SCHED
    API --> REC
    TOTP --> DB
    SCHED --> DB
    SCHED --> PUSH
    API --> MEDIA
```

---

## 5 Core Pillars at a Glance

| Pillar | Capability | How It Works |
| :--- | :--- | :--- |
| **1. Anti-Spoofing & Hardware-Free Verification** | **Rotating 30s TOTP QR** | Desk kiosk refreshes HMAC-SHA256 QR codes every 30s; photographed codes expire immediately. |
| | **Geofenced Check-In** | Haversine GPS validation enforces a **35–50m** building/lab radius before allowing check-in. |
| | **Web NFC Tap Fallback** | Supports `NDEFReader` NFC desk tags (plus desktop tap simulation) with zero camera needed. |
| **2. Smart Fairness & Queue Automation** | **Standby Auto-Claim** | Missing the **10-min grace window** forfeits the slot and pushes a **5-min claim offer** to Standby #1. |
| | **Reputation & Credits** | Weekly credits & reliability score; no-shows cap advance bookings to **2 hours** instead of **7 days**. |
| | **Smart +30m Extension** | Active sessions ending in `≤10m` with an open next slot receive a one-tap `+30 min` push. |
| **3. Equipment Health & Maintenance** | **Pre/Post Photo Checklist** | 1–5 condition ratings, notes, and inspection photos saved per session for full traceability. |
| | **One-Tap Report Broken** | Freezes unit bookings, shifts queued & upcoming users to an identical backup unit, and alerts admins. |
| | **Consumables & Meters** | Tracks runtime hours & wear (laser tube, nozzles) to trigger predictive maintenance alerts. |
| **4. Event & Multi-Resource Intelligence** | **Event Passport & Flow** | Links `Registration → Lunch → Swag → Judging` QR/NFC stations with live bottleneck detection. |
| | **Group Split-Booking** | Tag 2–4 teammates on 6-person rooms; requires `≥50%` scan-in quorum to unlock and prevent hoarding. |
| | **Best Time to Visit** | Recommends lowest-wait hourly windows and available quiet backup rooms from occupancy history. |
| **5. Offline-First PWA & Instant Alerts** | **Offline QR Pass Wallet** | Service Worker + local HMAC-signed passes allow zero-signal basement check-ins with auto-sync. |
| | **Multi-Channel Alerts** | Automated **15-min reminder**, **8-min forfeit warning**, and **waitlist open** alerts via Web Push, Telegram & WhatsApp. |

---

## Visual Workflow Diagrams

### Anti-Spoofing & Group Quorum Check-In
```mermaid
sequenceDiagram
    actor User as Student / Teammate
    participant Kiosk as Desk Kiosk (30s QR / NFC)
    participant App as PWA Client (GPS + Camera)
    participant API as Express Verification API

    Kiosk->>App: Live 30s TOTP QR or Desk NFC UID
    App->>API: POST /api/checkin (token/NFC + GPS + Pre-Photo)
    API->>API: Check Haversine distance <= 35-50m
    API->>API: Validate current 30s TOTP step or NFC UID
    alt Solo Booking
        API-->>App: Unlocked (checked_in) + Save Pre-Check Audit
    else Group Split-Booking (2-4 tagged teammates)
        API->>API: Mark member scanned (check >= 50% quorum)
        API-->>App: group_pending until >= 50% scan -> then checked_in
    end
```

### Smart Fairness, Grace Window & Extension Loop
```mermaid
flowchart TD
    B["Confirmed Booking Created"] --> R15["T-15m: Send Reminder (Web Push + Telegram + WhatsApp)"]
    R15 --> START["Slot Start Time"]
    START --> CHECK{"Checked In?"}
    CHECK -->|"Yes"| ACTIVE["Active Session"]
    CHECK -->|"No at +8m"| W8["T+8m: Send 'About to Forfeit (2m Left)' Warning"]
    W8 --> CHECK10{"Checked In by +10m?"}
    CHECK10 -->|"No (No-Show)"| PENALTY["Deduct 2 Credits, -15% Reliability, Cap Window to 2h"]
    PENALTY --> STANDBY["Push 5-Min Auto-Claim Offer to Standby #1"]
    STANDBY -->|"Missed 5m"| CASCADE["Cascade Offer to Standby #2"]
    ACTIVE --> END10{"Ending in <=10m & Next Slot Free?"}
    END10 -->|"Yes"| EXT["Push One-Tap '+30 min Extension'"]
```

### One-Tap Report Broken & Automated Backup Failover
```mermaid
flowchart LR
    FLAG["User Taps 'Report Broken'"] --> FREEZE["Unit Status -> Maintenance (Bookings Frozen)"]
    FREEZE --> FIND["Find Identical Backup (same model_group)"]
    FIND --> SHIFT1["Auto-Migrate Upcoming Bookings to Backup"]
    FIND --> SHIFT2["Auto-Shift Standby Queue to Backup"]
    FREEZE --> ADMIN["Dispatch Urgent Fault Alert + Photo to Lab Admins"]
```

---

## Try It Live on Vercel ([Demo Link](https://event-resource-and-queue-tracker-ma.vercel.app/))

Use the top bar **User Switcher** and **`+5m` / `+10m` Time-Warp** buttons to test every workflow in seconds:

| Persona | Role / State | Best Flow to Test |
| :--- | :--- | :--- |
| **Maya Lin** | `9 credits • 96% reliability` | Active Prusa #01 session (click `+5m` to trigger `+30m Extension` push); Group organizer on Room 204 |
| **Alex Rivera** | `8 credits • 91% reliability` | Scan into Maya's Room 204 to satisfy `2/3` (`≥50%`) Group Quorum; #1 Standby on Laser #01 |
| **Sam Patel** | `2 credits • 58% reliability` | Capped to **2-hour** advance bookings; triggers **8-min forfeit warning** (`+1m/+2m`) and **10-min no-show** (`+5m`) |
| **Dr. Elena Vance** | `Lab Admin` | View **Equipment Health** meters, predictive maintenance alerts, and resolve maintenance faults |

---

## Project Structure

```text
├── api/
│   └── index.js                  # Vercel Serverless Function entrypoint
├── public/
│   ├── icon.svg                  # App / PWA icon
│   ├── manifest.json             # Web App Manifest
│   └── sw.js                     # Service Worker (offline app-shell caching)
├── server/
│   ├── alerts.js                 # Web Push + Telegram + WhatsApp dispatcher
│   ├── app.js                    # Express API routes & business logic
│   ├── db.js                     # node:sqlite schema, seed data & Vercel /tmp support
│   ├── geo.js                    # Haversine GPS geofence validation
│   ├── index.js                  # Local Node server + 5s scheduler loop
│   ├── scheduler.js              # 15m/8m/10m grace, extension & predictive meter ticks
│   └── totp.js                   # 30-second HMAC-SHA256 rotating QR generator/verifier
├── src/
│   ├── components/
│   │   ├── BookingModal.jsx      # Split-booking teammate selector + Best Time Recommender
│   │   ├── CheckInOutModal.jsx   # 30s QR / NFC tap + GPS presets + photo proof checklist
│   │   ├── EquipmentHealthView.jsx
│   │   ├── EventPassportView.jsx # Multi-stage HackFest checkpoints & bottleneck dashboard
│   │   ├── FairnessQueueView.jsx # Grace timers, standby queue & credit leaderboard
│   │   ├── KioskView.jsx         # Live 30s rotating QR desk display
│   │   ├── NotificationCenter.jsx
│   │   ├── OfflineWalletView.jsx # Offline QR Pass Wallet + alert channel settings
│   │   ├── ReportBrokenModal.jsx
│   │   └── ResourceGrid.jsx
│   ├── api.js
│   ├── App.jsx
│   └── main.jsx
├── .env.example
├── package.json
└── vercel.json
```

---

## Local Development & Vercel Deployment

### Run Locally
```bash
npm install
npm run dev
```
- **Frontend**: `http://localhost:5173`
- **Backend API**: `http://localhost:3001`

### Environment Variables (Optional)
Copy `.env.example` to `.env` (or configure in Vercel Project Settings):

| Variable | Purpose |
| :--- | :--- |
| `OFFLINE_PASS_SECRET` | HMAC secret for signing Offline PWA Pass Wallet QR tokens |
| `TELEGRAM_BOT_TOKEN` | Enables live Telegram Bot message delivery alongside simulated logs |
| `TELEGRAM_DEFAULT_CHAT_ID` | Target chat ID for live Telegram bot alerts |
| `WHATSAPP_WEBHOOK_URL` | Webhook endpoint for live WhatsApp alert delivery |

> **Vercel Serverless Note**: [vercel.json](./vercel.json) builds Vite into `dist/` and rewrites `/api/*` and `/uploads/*` to [api/index.js](./api/index.js). When `VERCEL` is set, [server/db.js](./server/db.js) stores SQLite and uploaded inspection photos in `/tmp/labpulse-data` and `/tmp/labpulse-uploads` automatically.
