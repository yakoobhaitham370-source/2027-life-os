# 2027 Life OS

An offline-first, solo-user **Personal Operating System** PWA hosted on **Netlify** with **Google Sheets, Drive, Docs, and Calendar** as the serverless backend via **Google Apps Script**.

## Features
- **Today Command Center** — 2027 progress bar, time-blocked tasks with subtasks, interleaved Google Calendar schedule, flexible-schedule habits, and quick mood/energy check-in.
- **Tasks** — Priorities, time blocks, recurrence (`daily`, `weekly`, `monthly`), inline expandable subtasks, and Mandala goal links.
- **Habits** — Boolean check-ins or numeric targets (`− / +` steppers), custom weekly schedules where **rest days never break streaks**, and 30-day mini heatmaps.
- **64-Goal Mandala Chart (9×9 Harada Method)** — Full 9×9 desktop grid, mobile 3×3 pillar zoom, slide-over detail drawer to link or spawn Tasks & Habits, and automatic live progress rollup.
- **Calendar** — Month, Week, and Day views combining Google Calendar events, app events, time-blocked tasks, habit heat dots, and journal indicators with two-way Google Calendar sync.
- **Structured Journal** — Mood/energy (1–5), wins, gratitude, reflection, notes, tags, client-side compressed photos (1200px JPEG 0.78 → Google Drive), searchable history, and monthly Google Docs (`2027_Journal_YYYY-MM`).
- **Dual-Mode Vision Board** — Switch between pillar-filterable **Masonry Grid** and pointer-enabled **Freeform Canvas** (drag, resize, z-index layer) with Drive upload or external image URLs.

## Quick Setup

### 1. Deploy Google Apps Script Backend
1. Open [script.google.com](https://script.google.com) → **New project**.
2. Paste `Code.gs` and save.
3. Add **`SECRET_SYNC_KEY`** in **Project Settings → Script Properties** (or run `generateAndSaveSecretKey()` once and copy the key from the Execution Log).
4. Run **`initializeWorkspace()`** once to create:
   - Spreadsheet `2027_LifeOS_DB` (7 tabs, pre-seeded 73 Mandala rows)
   - Drive folder `2027_LifeOS_Media`
   - Drive folder `2027_LifeOS_Journals`
5. Click **Deploy → New deployment → Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**
6. Copy the **Web app URL** (`https://script.google.com/macros/s/.../exec`).

### 2. Deploy Frontend to Netlify
- **Fastest:** Drag and drop the `2027-life-os` folder onto [app.netlify.com/drop](https://app.netlify.com/drop). *(You can remove `Code.gs` before uploading, and `netlify.toml` also blocks `/Code.gs` with a 404.)*
- **Git:** Push this folder to a repo and connect it to Netlify (`netlify.toml` configures zero-build publish `.`).

### 3. Connect Each Device (Zero Login)
1. Open your Netlify URL on phone, tablet, or laptop.
2. In the **Settings** modal, paste your **Web App URL** and **Secret Sync Key**.
3. Click **Test Connection** → **Save & Connect**.
4. *(Optional)* Use browser **Add to Home Screen / Install App** for standalone PWA mode.

## Sync & Offline Behavior
- Reads/writes hit `localStorage` (`lifeos_2027_state`) instantaneously.
- Every item stores `id` (or `cellId`), `updatedAt` (ISO), and `deleted` tombstones.
- Conflicts resolve via **Last-Write-Wins per item** so multi-device edits merge cleanly.
- Background sync runs on app open, tab focus (45s throttle), reconnect (`online`), and 1.8s debounce after edits.

## Files
| File | Purpose |
| --- | --- |
| `Code.gs` | Google Apps Script backend (paste into script.google.com) |
| `index.html` | App shell, navigation, modals |
| `styles.css` | Modern Bento design system, Light/Dark themes |
| `app.js` | Offline-first store, LWW sync engine, Today, Tasks, Habits |
| `mandala.js` | 64-goal 9×9 / 3×3 Mandala chart & live rollup engine |
| `calendar.js` | Month / Week / Day calendar + two-way Google Calendar sync |
| `journal.js` | Structured journal + Canvas image compressor/Drive uploader |
| `vision.js` | Dual-mode Masonry & Freeform Canvas Vision Board |
| `manifest.json` | Installable PWA metadata |
| `sw.js` | Network-First shell / Cache-First static Service Worker |
| `netlify.toml` | Security & PWA cache headers + Code.gs block rule |
