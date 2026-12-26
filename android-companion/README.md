# 2027 Life OS — Native Android Widgets (Phone + HONOR MagicPad 2)

Capacitor + Kotlin **Jetpack Glance** home-screen widget companion for **2027 Life OS**, backed by your existing Netlify PWA and Apps Script (`Asia/Baghdad`).

## Security & Architecture Guarantees
- **No `Code.gs` or Google Sheets schema changes** — all 8 tabs stay untouched.
- **No `SECRET_SYNC_KEY` in intents, URIs, or APK code** — widgets read a compact, secret-free JSON snapshot pushed by the WebView (`window.AndroidWidgetBridge.saveSnapshot(json)`).
- **RTL / Iraqi Arabic + English safety** — dynamic titles and chips are isolated with Unicode Bidi Isolate characters (`\u2068...\u2069` FSI/PDI and `\u2066...\u2069` LRI/PDI) via `BidiText.kt`, so mixed lines like `صيدلية مسار الدواء · 3:00 PM` render cleanly inside RemoteViews.
- **Responsive Phone & Tablet Layouts** — targets compact phones (`4×2`) and **HONOR MagicPad 2** (`5×3` / `6×3`) using Glance `SizeMode.Responsive`, flat Swiss Precision surfaces (`Light` / `Dark` / `Warm Sepia`), and monospace tabular numbers.

---

## Included Widgets
1. **Life OS · AI Dump** (`AiDumpWidget.kt`) — 1-tap launch into `#braindump` plus mic shortcut (`#braindump?voice=1` + optional `ACTION_VOICE_SEARCH_HINT`). On MagicPad 2 (`5×3`/`6×3`), adds live `MITs / Tasks / Habits` counters and your Q1 sprint label.
2. **Life OS · MITs & Tasks** (`TodayTasksWidget.kt`) — up to **3 pinned MITs** at the top with emerald accent styling, followed by remaining open tasks for today. MagicPad 2 adds the 3-goal **Q1 progress strip**. Tapping MITs opens `#today`; tapping tasks opens `#tasks`.
3. **Life OS · Habits** (`HabitTrackerWidget.kt`) — scheduled habits for today, **1-tap optimistic toggle** (queued back to the WebView bridge via `consumePendingActions()`), numeric progress (`val/target unit`), monospace streak badge, and amber **`Don't miss twice`** indicator. Tapping the row body opens `#habits`.

---

## Quick Setup & Build

### 1. Configure your Netlify PWA URL (NO secrets)
Replace `https://<your-site>.netlify.app` in **both** places:
- `android-companion/capacitor.config.json` → `server.url`
- `android-companion/android/app/build.gradle.kts` → `lifeOsPwaUrl` (or pass `-PLIFEOS_PWA_URL=https://your-site.netlify.app` to Gradle)

### 2. Install Capacitor & Sync
```bash
cd android-companion
npm install
npx cap sync android
```

### 3. Build & Install on Phone / HONOR MagicPad 2
Open `android-companion/android` in **Android Studio** (or build via Gradle):
```bash
cd android-companion/android
./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```
*(Or copy `app-debug.apk` to your phone & MagicPad 2 and install.)*

### 4. First Launch & Widget Placement
1. Open the **2027 Life OS** app once and configure your Apps Script URL + Secret Sync Key inside the in-app **Settings** modal (stored only inside WebView `localStorage`).
2. Long-press your home screen → **Widgets** → **2027 Life OS**:
   - **Phone:** Place at default **`4×2`**.
   - **HONOR MagicPad 2:** Place and drag horizontally/vertically to **`5×3`** or **`6×3`** to unlock the expanded tablet Q1 strip & stat tiles.
3. **HONOR MagicPad 2 / MagicOS Tip:** To keep the **30-minute `WorkManager` refresh** active, go to **Settings → Battery → App launch → 2027 Life OS**, switch from *Manage automatically* to **Manage manually**, and keep *Auto-launch* and *Run in background* enabled.

---

## Refresh & Offline Behavior
- **Immediate:** Any task edit, habit check-in, MIT/Q1 change, theme switch, or sync pushes a fresh snapshot over `AndroidWidgetBridge.saveSnapshot(json)`.
- **Periodic:** `WidgetRefreshWorker` runs every **30 minutes** via `WorkManager` to update relative timestamps (`Updated 14m ago` / `Stale · HH:mm`) and detect midnight rollover in `Asia/Baghdad`.
- **Queued Habit Toggles:** Checking a habit from the widget updates the widget immediately and queues `{ action: "toggleHabit", habitId, date, timestamp }`. The next time the app opens or resumes, `MainActivity` drains the queue into `window.LifeOS.widgets.drainPendingActions()`, marks dirty, and syncs to Google Sheets.
- **1-Tap Refresh Button:** Updates widget display immediately; if the snapshot is stale (`>= 60m` or past midnight in `Asia/Baghdad`), opens the app to trigger a live sync safely.
