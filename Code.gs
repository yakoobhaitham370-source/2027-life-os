/**
 * ============================================================================
 * 2027 Life OS — Google Workspace Serverless Backend (Google Apps Script)
 * ============================================================================
 * Provides:
 *   1. Auto-provisioning workspace (`initializeWorkspace()`)
 *      - Google Sheet: `2027_LifeOS_DB` (7 typed tabs)
 *      - Google Drive: `2027_LifeOS_Media` (compressed photos)
 *      - Google Drive: `2027_LifeOS_Journals` (monthly Docs `2027_Journal_YYYY-MM`)
 *   2. Secret-key-authenticated `doGet` / `doPost` JSON router (CORS-safe)
 *   3. Lock-protected Last-Write-Wins (LWW) batch sync per item via `updatedAt`
 *   4. Base64 image upload to Drive with safe deletion scoped to media folder
 *   5. Formatted, chronologically ordered monthly Google Docs journal writer
 *   6. Two-way Google Calendar sync (`CalendarApp`) with recurring event safety
 *
 * SETUP:
 *   1. Paste this entire file into Apps Script (https://script.google.com).
 *   2. Set Script Property `SECRET_SYNC_KEY` in Project Settings -> Script Properties
 *      (OR run `generateAndSaveSecretKey()` once and copy the key from Execution Log).
 *   3. Select `initializeWorkspace` in the toolbar and click Run (grant permissions).
 *   4. Deploy -> New deployment -> Web app:
 *        - Execute as: Me
 *        - Who has access: Anyone
 *   5. Copy the Web App URL and your Secret Sync Key into the 2027 Life OS Settings modal.
 * ============================================================================
 */

/* global SpreadsheetApp, DriveApp, DocumentApp, CalendarApp, ContentService,
          PropertiesService, LockService, Utilities, Session, Logger */

const APP_VERSION = '1.0.0';

const PROP_KEYS = {
  SECRET_KEY: 'SECRET_SYNC_KEY',
  SPREADSHEET_ID: 'SPREADSHEET_ID',
  MEDIA_FOLDER_ID: 'MEDIA_FOLDER_ID',
  JOURNALS_FOLDER_ID: 'JOURNALS_FOLDER_ID',
  GEMINI_KEY: 'GEMINI_API_KEY',
  GOOGLE_TASK_LIST_ID: 'googleTaskListId',
};

const NAMES = {
  SPREADSHEET: '2027_LifeOS_DB',
  MEDIA_FOLDER: '2027_LifeOS_Media',
  JOURNALS_FOLDER: '2027_LifeOS_Journals',
  JOURNAL_DOC_PREFIX: '2027_Journal_',
};

const LIMITS = {
  MAX_IMAGE_BYTES: 5 * 1024 * 1024, // 5 MB decoded cap
  LOCK_TIMEOUT_MS: 25000,
  CALENDAR_LOOKBACK_DAYS: 30,
  CALENDAR_LOOKAHEAD_DAYS: 60,
  DEFAULT_EVENT_DURATION_MIN: 60,
};

const ALLOWED_IMAGE_MIMES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

/**
 * Canonical schema for every tab in `2027_LifeOS_DB`.
 * `key`: primary key column used for Last-Write-Wins merging.
 * `textCols`: forced to plain text ('@') so Sheets never mangles dates/times/JSON.
 * `boolCols`: normalized to true/false on read & write.
 * `numCols`: normalized to numbers (or '' if blank) on read & write.
 */
const SCHEMA = {
  Mandala: {
    key: 'cellId',
    headers: [
      'cellId', 'pillarIndex', 'goalIndex', 'type', 'title',
      'icon', 'color', 'targetValue', 'currentValue', 'progressPct', 'updatedAt',
    ],
    textCols: ['cellId', 'type', 'title', 'icon', 'color', 'updatedAt'],
    boolCols: [],
    numCols: ['pillarIndex', 'goalIndex', 'targetValue', 'currentValue', 'progressPct'],
    jsonCols: [],
  },
  Tasks: {
    key: 'id',
    headers: [
      'id', 'title', 'dueDate', 'startTime', 'endTime', 'priority',
      'recurrence', 'subtasksJson', 'mandalaGoalId', 'completed',
      'completedAt', 'updatedAt', 'deleted', 'googleTaskId',
    ],
    textCols: [
      'id', 'title', 'dueDate', 'startTime', 'endTime', 'priority',
      'recurrence', 'subtasksJson', 'mandalaGoalId', 'completedAt', 'updatedAt',
      'googleTaskId',
    ],
    boolCols: ['completed', 'deleted'],
    numCols: [],
    jsonCols: ['subtasksJson'],
  },
  Habits: {
    key: 'id',
    headers: [
      'id', 'title', 'type', 'targetValue', 'unit',
      'scheduleDaysJson', 'mandalaGoalId', 'color', 'updatedAt', 'deleted',
    ],
    textCols: [
      'id', 'title', 'type', 'unit', 'scheduleDaysJson',
      'mandalaGoalId', 'color', 'updatedAt',
    ],
    boolCols: ['deleted'],
    numCols: ['targetValue'],
    jsonCols: ['scheduleDaysJson'],
  },
  HabitLogs: {
    key: 'id',
    headers: ['id', 'habitId', 'date', 'value', 'completed', 'updatedAt'],
    textCols: ['id', 'habitId', 'date', 'updatedAt'],
    boolCols: ['completed'],
    numCols: ['value'],
    jsonCols: [],
  },
  CalendarEvents: {
    key: 'id',
    headers: [
      'id', 'googleEventId', 'title', 'date', 'startTime',
      'endTime', 'notes', 'source', 'updatedAt', 'deleted',
    ],
    textCols: [
      'id', 'googleEventId', 'title', 'date', 'startTime',
      'endTime', 'notes', 'source', 'updatedAt',
    ],
    boolCols: ['deleted'],
    numCols: [],
    jsonCols: [],
  },
  JournalMeta: {
    key: 'id',
    headers: [
      'id', 'date', 'mood', 'energy', 'wins', 'gratitude',
      'reflection', 'notes', 'tagsJson', 'photoDriveUrl',
      'docId', 'updatedAt', 'deleted',
    ],
    textCols: [
      'id', 'date', 'wins', 'gratitude', 'reflection', 'notes',
      'tagsJson', 'photoDriveUrl', 'docId', 'updatedAt',
    ],
    boolCols: ['deleted'],
    numCols: ['mood', 'energy'],
    jsonCols: ['tagsJson'],
  },
  VisionBoard: {
    key: 'id',
    headers: [
      'id', 'pillarIndex', 'title', 'affirmation', 'targetDate',
      'imageUrl', 'x', 'y', 'width', 'height', 'zIndex', 'updatedAt', 'deleted',
    ],
    textCols: ['id', 'title', 'affirmation', 'targetDate', 'imageUrl', 'updatedAt'],
    boolCols: ['deleted'],
    numCols: ['pillarIndex', 'x', 'y', 'width', 'height', 'zIndex'],
    jsonCols: [],
  },
  Books: {
    key: 'id',
    headers: [
      'id', 'weekNum', 'title', 'author', 'status', 'currentPage',
      'totalPages', 'pillarIndex', 'rating', 'coverUrl', 'takeaways',
      'finishedDate', 'updatedAt', 'deleted',
    ],
    textCols: [
      'id', 'title', 'author', 'status', 'coverUrl',
      'takeaways', 'finishedDate', 'updatedAt',
    ],
    boolCols: ['deleted'],
    numCols: ['weekNum', 'currentPage', 'totalPages', 'pillarIndex', 'rating'],
    jsonCols: [],
  },
};

const TABLE_NAMES = Object.keys(SCHEMA);

/** Pre-filled 8 Mandala life pillars (matches Harada 9x9 layout). */
const DEFAULT_PILLARS = [
  { title: 'Sleep',    icon: 'moon',       color: '#7C8CF8' },
  { title: 'Movement', icon: 'activity',   color: '#4ECDC4' },
  { title: 'Food',     icon: 'salad',      color: '#7BC96F' },
  { title: 'Focus',    icon: 'target',     color: '#F6AE5B' },
  { title: 'Mindset',  icon: 'sparkles',   color: '#C38DF5' },
  { title: 'People',   icon: 'users',      color: '#F48FB1' },
  { title: 'Money',    icon: 'wallet',     color: '#5AB9EA' },
  { title: 'Phone',    icon: 'smartphone', color: '#94A3B8' },
];

// ============================================================================
// 1. ONE-TIME SETUP & WORKSPACE INITIALIZATION
// ============================================================================

/**
 * Optional helper: generates a strong random Secret Sync Key and stores it in
 * Script Properties (only if none exists yet). View the key in Execution Log.
 */
function generateAndSaveSecretKey() {
  const props = PropertiesService.getScriptProperties();
  const existing = props.getProperty(PROP_KEYS.SECRET_KEY);
  if (existing && existing.trim().length > 0) {
    Logger.log('SECRET_SYNC_KEY is already set (length %s). Refusing to overwrite.', existing.length);
    Logger.log('To rotate it, delete or edit SECRET_SYNC_KEY in Project Settings -> Script Properties.');
    return existing;
  }
  const key = 'los27_' + Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 12);
  props.setProperty(PROP_KEYS.SECRET_KEY, key);
  Logger.log('Generated & saved SECRET_SYNC_KEY: %s', key);
  Logger.log('Copy this key into your 2027 Life OS Settings modal.');
  return key;
}

/**
 * Idempotent workspace provisioner.
 * Creates (if missing) the Spreadsheet (with all 7 tabs + headers + seeded
 * Mandala pillars), Drive media folder, and Drive journals folder.
 * Safe to re-run at any time — never duplicates or wipes user data.
 */
function initializeWorkspace() {
  const props = PropertiesService.getScriptProperties();
  const ss = getOrCreateSpreadsheet_(props);
  const mediaFolder = getOrCreateFolder_(props, PROP_KEYS.MEDIA_FOLDER_ID, NAMES.MEDIA_FOLDER);
  const journalsFolder = getOrCreateFolder_(props, PROP_KEYS.JOURNALS_FOLDER_ID, NAMES.JOURNALS_FOLDER);

  // Ensure all 7 tabs exist with exact headers and plain-text column formatting
  TABLE_NAMES.forEach((name) => {
    ensureSheetSchema_(ss, name, SCHEMA[name]);
  });

  // Remove default empty "Sheet1" if created on a brand-new spreadsheet
  const defaultSheet = ss.getSheetByName('Sheet1');
  if (defaultSheet && ss.getSheets().length > 1 && defaultSheet.getLastRow() === 0) {
    ss.deleteSheet(defaultSheet);
  }

  // Seed canonical 73 Mandala rows (1 center + 8 pillars + 64 blank goals) if empty
  seedMandalaIfEmpty_(ss);

  const hasSecret = Boolean((props.getProperty(PROP_KEYS.SECRET_KEY) || '').trim());
  const summary = {
    ok: true,
    spreadsheetId: ss.getId(),
    spreadsheetUrl: ss.getUrl(),
    mediaFolderId: mediaFolder.getId(),
    mediaFolderUrl: mediaFolder.getUrl(),
    journalsFolderId: journalsFolder.getId(),
    journalsFolderUrl: journalsFolder.getUrl(),
    secretKeyConfigured: hasSecret,
    calendarTimeZone: getCalendarTimeZone_(),
  };

  Logger.log('2027 Life OS Workspace Initialized:\n%s', JSON.stringify(summary, null, 2));
  if (!hasSecret) {
    Logger.log('ACTION REQUIRED: Set SECRET_SYNC_KEY in Project Settings -> Script Properties, or run generateAndSaveSecretKey().');
  }
  return summary;
}

/** Ensures the Spreadsheet exists by saved ID, then by Drive name, else creates it. */
function getOrCreateSpreadsheet_(props) {
  const savedId = props.getProperty(PROP_KEYS.SPREADSHEET_ID);
  if (savedId) {
    try {
      const ss = SpreadsheetApp.openById(savedId);
      if (ss) return ss;
    } catch (err) {
      Logger.log('Saved spreadsheet ID unreachable (%s), searching by name.', err.message);
    }
  }

  const matches = DriveApp.getFilesByName(NAMES.SPREADSHEET);
  while (matches.hasNext()) {
    const file = matches.next();
    if (!file.isTrashed() && file.getMimeType() === MimeType.GOOGLE_SHEETS) {
      props.setProperty(PROP_KEYS.SPREADSHEET_ID, file.getId());
      return SpreadsheetApp.openById(file.getId());
    }
  }

  const ss = SpreadsheetApp.create(NAMES.SPREADSHEET);
  props.setProperty(PROP_KEYS.SPREADSHEET_ID, ss.getId());
  return ss;
}

/** Ensures a Drive folder exists by saved ID, then by exact name, else creates it. */
function getOrCreateFolder_(props, propKey, folderName) {
  const savedId = props.getProperty(propKey);
  if (savedId) {
    try {
      const folder = DriveApp.getFolderById(savedId);
      if (folder && !folder.isTrashed()) return folder;
    } catch (err) {
      Logger.log('Saved folder ID %s unreachable (%s), searching by name.', propKey, err.message);
    }
  }

  const matches = DriveApp.getFoldersByName(folderName);
  while (matches.hasNext()) {
    const folder = matches.next();
    if (!folder.isTrashed()) {
      props.setProperty(propKey, folder.getId());
      return folder;
    }
  }

  const folder = DriveApp.createFolder(folderName);
  props.setProperty(propKey, folder.getId());
  return folder;
}

/** Creates a tab if missing, enforces exact headers, styling, and text formats. */
function ensureSheetSchema_(ss, name, schema) {
  let sheet = ss.getSheetByName(name);
  const colCount = schema.headers.length;

  if (!sheet) {
    sheet = ss.insertSheet(name);
  }

  const lastRow = sheet.getLastRow();
  if (lastRow === 0) {
    sheet.getRange(1, 1, 1, colCount).setValues([schema.headers]);
    sheet.setFrozenRows(1);
    const headerRange = sheet.getRange(1, 1, 1, colCount);
    headerRange
      .setFontWeight('bold')
      .setBackground('#1E293B')
      .setFontColor('#F8FAFC')
      .setHorizontalAlignment('left')
      .setVerticalAlignment('middle');
    sheet.setRowHeight(1, 30);

    // Apply plain-text formatting across data rows to prevent date/time coercion
    applyTextColumnFormats_(sheet, schema, 2, Math.max(sheet.getMaxRows() - 1, 500));
  } else {
    // Ensure any missing trailing headers from future schema updates are appended safely
    if (sheet.getMaxColumns() < colCount) {
      sheet.insertColumnsAfter(sheet.getMaxColumns(), colCount - sheet.getMaxColumns());
    }
    const currentHeaders = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), colCount)).getValues()[0];
    const headerStrs = currentHeaders.map((h) => String(h || '').trim());
    let updated = false;
    schema.headers.forEach((h, idx) => {
      if (headerStrs[idx] !== h && !headerStrs[idx]) {
        currentHeaders[idx] = h;
        updated = true;
      }
    });
    if (updated) {
      sheet.getRange(1, 1, 1, colCount).setValues([currentHeaders.slice(0, colCount)]);
      applyTextColumnFormats_(sheet, schema, 2, Math.max(sheet.getMaxRows() - 1, 500));
    }
    if (sheet.getFrozenRows() < 1) sheet.setFrozenRows(1);
  }

  return sheet;
}

/** Formats specified string/date/time/JSON columns as plain text ('@'). */
function applyTextColumnFormats_(sheet, schema, startRow, numRows) {
  if (numRows <= 0) return;
  const maxRows = sheet.getMaxRows();
  const safeRows = Math.min(numRows, Math.max(0, maxRows - startRow + 1));
  if (safeRows <= 0) return;

  schema.textCols.forEach((colName) => {
    const colIdx = schema.headers.indexOf(colName);
    if (colIdx !== -1) {
      sheet.getRange(startRow, colIdx + 1, safeRows, 1).setNumberFormat('@');
    }
  });
}

/** Seeds 1 center cell + 8 pillars + 64 blank sub-goal cells into Mandala tab. */
function seedMandalaIfEmpty_(ss) {
  const sheet = ss.getSheetByName('Mandala');
  if (!sheet || sheet.getLastRow() > 1) return;

  // Epoch timestamp so the first user edit on any device cleanly wins LWW
  const epochIso = '1970-01-01T00:00:00.000Z';
  const rows = [];

  // Center cell ([4,4] in 9x9 grid)
  rows.push([
    'center', -1, -1, 'center', '2027: My Best Year Yet',
    'compass', '#6366F1', '', '', 0, epochIso,
  ]);

  // 8 Life Pillars + 8 actionable sub-goals per pillar (64 goals total)
  DEFAULT_PILLARS.forEach((pillar, pIdx) => {
    rows.push([
      `p${pIdx}`, pIdx, -1, 'pillar', pillar.title,
      pillar.icon, pillar.color, '', '', 0, epochIso,
    ]);
    for (let gIdx = 0; gIdx < 8; gIdx++) {
      rows.push([
        `p${pIdx}_g${gIdx}`, pIdx, gIdx, 'goal', '',
        '', pillar.color, '', '', 0, epochIso,
      ]);
    }
  });

  applyTextColumnFormats_(sheet, SCHEMA.Mandala, 2, rows.length);
  sheet.getRange(2, 1, rows.length, SCHEMA.Mandala.headers.length).setValues(rows);
}

// ============================================================================
// 2. HTTP ROUTERS (doGet / doPost) & SECRET KEY VALIDATION
// ============================================================================

/**
 * Handles GET requests (prefer POST for mutations so the secret key never
 * appears in URL logs). Validates `key` / `secretKey` on every request.
 */
function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    const providedKey = params.secretKey || params.key || '';
    const authErr = validateSecretKey_(providedKey);
    if (authErr) return jsonResponse_(authErr);

    const action = String(params.action || 'ping').trim();

    switch (action) {
      case 'ping':
        return jsonResponse_(handlePing_());

      case 'pull':
      case 'getAll':
        return jsonResponse_(handlePull_(params.tables ? params.tables.split(',') : null));

      case 'getTable': {
        const table = String(params.table || '').trim();
        if (!SCHEMA[table]) {
          return jsonResponse_({ ok: false, error: 'Invalid table: ' + table, code: 'BAD_REQUEST' });
        }
        return jsonResponse_({
          ok: true,
          table,
          records: readTable_(getSpreadsheet_(), table),
          serverTime: new Date().toISOString(),
        });
      }

      case 'syncCalendar':
        return withLock_(() => jsonResponse_(handleCalendarSync_({
          startDate: params.startDate,
          endDate: params.endDate,
        })));

      default:
        return jsonResponse_({ ok: false, error: 'Unknown GET action: ' + action, code: 'BAD_REQUEST' });
    }
  } catch (err) {
    return jsonResponse_(errorPayload_(err));
  }
}

/**
 * Handles POST requests. Expects JSON string body (works cleanly with
 * `Content-Type: text/plain;charset=utf-8` to avoid CORS preflight on Netlify).
 */
function doPost(e) {
  try {
    let payload = {};
    if (e && e.postData && e.postData.contents) {
      try {
        payload = JSON.parse(e.postData.contents);
      } catch (parseErr) {
        return jsonResponse_({ ok: false, error: 'Invalid JSON request body', code: 'BAD_JSON' });
      }
    }

    const params = (e && e.parameter) || {};
    const providedKey = payload.secretKey || payload.key || params.secretKey || params.key || '';
    const authErr = validateSecretKey_(providedKey);
    if (authErr) return jsonResponse_(authErr);

    const action = String(payload.action || params.action || '').trim();

    switch (action) {
      case 'ping':
        return jsonResponse_(handlePing_());

      case 'getConfig':
        return jsonResponse_(handleGetConfig_());

      case 'pull':
      case 'getAll':
        return jsonResponse_(handlePull_(Array.isArray(payload.tables) ? payload.tables : null));

      case 'sync':
        return withLock_(() => jsonResponse_(handleSync_(payload)));

      case 'upsert':
        return withLock_(() => jsonResponse_(handleUpsert_(payload)));

      case 'uploadImage':
        return withLock_(() => jsonResponse_(handleUploadImage_(payload)));

      case 'deleteMedia':
        return withLock_(() => jsonResponse_(handleDeleteMedia_(payload)));

      case 'syncCalendar':
        return withLock_(() => jsonResponse_(handleCalendarSync_(payload)));

      case 'syncGoogleTasks':
        return withLock_(() => jsonResponse_(handleSyncGoogleTasks_(payload)));

      case 'syncJournalDoc':
        return withLock_(() => jsonResponse_(handleSyncJournalDoc_(payload)));

      case 'brainDump':
        return withLock_(() => jsonResponse_(handleBrainDump_(payload)));

      case 'triageTasks':
        return jsonResponse_(handleTriageTasks_(payload));

      default:
        return jsonResponse_({ ok: false, error: 'Unknown POST action: ' + action, code: 'BAD_REQUEST' });
    }
  } catch (err) {
    return jsonResponse_(errorPayload_(err));
  }
}

/** Constant-time string equality check against Script Property SECRET_SYNC_KEY. */
function validateSecretKey_(provided) {
  const expected = (PropertiesService.getScriptProperties().getProperty(PROP_KEYS.SECRET_KEY) || '').trim();
  if (!expected) {
    return {
      ok: false,
      error: 'Server SECRET_SYNC_KEY is not configured. Set it in Apps Script Project Settings -> Script Properties or run generateAndSaveSecretKey().',
      code: 'CONFIG_ERROR',
    };
  }
  const actual = String(provided || '');
  if (!safeEquals_(expected, actual)) {
    return {
      ok: false,
      error: 'Invalid secret sync key.',
      code: 'UNAUTHORIZED',
    };
  }
  return null;
}

function safeEquals_(a, b) {
  const strA = String(a);
  const strB = String(b);
  let mismatch = strA.length ^ strB.length;
  const len = Math.max(strA.length, strB.length);
  for (let i = 0; i < len; i++) {
    const charA = i < strA.length ? strA.charCodeAt(i) : 0;
    const charB = i < strB.length ? strB.charCodeAt(i) : 0;
    mismatch |= charA ^ charB;
  }
  return mismatch === 0;
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  const acquired = lock.tryLock(LIMITS.LOCK_TIMEOUT_MS);
  if (!acquired) {
    return jsonResponse_({
      ok: false,
      error: 'Workspace is busy syncing from another device. Please retry in a moment.',
      code: 'LOCK_TIMEOUT',
    });
  }
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function errorPayload_(err) {
  Logger.log('Error: %s\n%s', err && err.message, err && err.stack);
  return {
    ok: false,
    error: (err && err.message) ? String(err.message) : 'Unexpected server error',
    code: 'SERVER_ERROR',
  };
}

// ============================================================================
// 3. CORE HANDLERS (PING, CONFIG, PULL, SYNC, UPSERT)
// ============================================================================

function handlePing_() {
  const props = PropertiesService.getScriptProperties();
  const ssId = props.getProperty(PROP_KEYS.SPREADSHEET_ID);
  return {
    ok: true,
    version: APP_VERSION,
    serverTime: new Date().toISOString(),
    calendarTimeZone: getCalendarTimeZone_(),
    workspaceInitialized: Boolean(ssId),
  };
}

function handleGetConfig_() {
  const props = PropertiesService.getScriptProperties();
  const ss = getSpreadsheet_();
  const mediaFolder = getOrCreateFolder_(props, PROP_KEYS.MEDIA_FOLDER_ID, NAMES.MEDIA_FOLDER);
  const journalsFolder = getOrCreateFolder_(props, PROP_KEYS.JOURNALS_FOLDER_ID, NAMES.JOURNALS_FOLDER);
  const counts = {};
  TABLE_NAMES.forEach((name) => {
    const sh = ss.getSheetByName(name);
    counts[name] = sh ? Math.max(0, sh.getLastRow() - 1) : 0;
  });
  return {
    ok: true,
    version: APP_VERSION,
    spreadsheetUrl: ss.getUrl(),
    mediaFolderUrl: mediaFolder.getUrl(),
    journalsFolderUrl: journalsFolder.getUrl(),
    calendarTimeZone: getCalendarTimeZone_(),
    rowCounts: counts,
    serverTime: new Date().toISOString(),
  };
}

function handlePull_(requestedTables) {
  const ss = getSpreadsheet_();
  const tables = filterValidTables_(requestedTables);
  const data = {};
  tables.forEach((name) => {
    data[name] = readTable_(ss, name);
  });
  return {
    ok: true,
    data,
    serverTime: new Date().toISOString(),
    calendarTimeZone: getCalendarTimeZone_(),
  };
}

/**
 * Primary offline-first merge endpoint.
 * Accepts `{ changes: { TableName: [...records] }, options: { syncCalendar, pushCalendar, startDate, endDate } }`.
 * Performs Last-Write-Wins merge per record using ISO `updatedAt`, updates
 * Google Docs for modified JournalMeta entries, optionally syncs Calendar,
 * and returns the full authoritative state so all devices converge cleanly.
 */
function handleSync_(payload) {
  const ss = getSpreadsheet_();
  const changes = (payload && payload.changes && typeof payload.changes === 'object')
    ? payload.changes
    : {};
  const options = (payload && payload.options && typeof payload.options === 'object')
    ? payload.options
    : {};

  const mergedStats = {};
  const winningJournalEntries = [];
  const winningCalendarRows = [];

  TABLE_NAMES.forEach((table) => {
    const incoming = Array.isArray(changes[table]) ? changes[table] : [];
    if (incoming.length === 0) {
      mergedStats[table] = { received: 0, applied: 0 };
      return;
    }

    const result = mergeTableLww_(ss, table, incoming);
    mergedStats[table] = { received: incoming.length, applied: result.applied.length };

    if (table === 'JournalMeta' && result.applied.length > 0) {
      winningJournalEntries.push(...result.applied);
    }
    if (table === 'CalendarEvents' && result.applied.length > 0) {
      winningCalendarRows.push(...result.applied);
    }
  });

  // Update monthly Google Docs only for journal entries that actually changed
  const docsResult = { updated: 0, deleted: 0, errors: [] };
  if (winningJournalEntries.length > 0 && options.syncJournalDocs !== false) {
    const docIdUpdates = [];
    winningJournalEntries.forEach((entry) => {
      try {
        if (!entry.date) return;
        if (entry.deleted) {
          removeJournalSectionFromDoc_(entry.date);
          docsResult.deleted++;
        } else {
          const res = upsertJournalEntryToDoc_(entry);
          docsResult.updated++;
          if (res.docId && res.docId !== entry.docId) {
            docIdUpdates.push({ id: entry.id, docId: res.docId });
          }
        }
      } catch (err) {
        docsResult.errors.push({ date: entry.date, id: entry.id, error: err.message });
      }
    });

    // Persist newly created docIds back to JournalMeta without clobbering newer client timestamps
    if (docIdUpdates.length > 0) {
      patchJournalDocIds_(ss, docIdUpdates);
    }
  }

  // Calendar sync: push changed app events, or run full two-way sync if requested
  let calendarResult = null;
  if (options.syncCalendar === true) {
    try {
      calendarResult = runCalendarSyncInternal_(ss, {
        startDate: options.startDate,
        endDate: options.endDate,
      });
    } catch (err) {
      calendarResult = { pushed: 0, pulled: 0, deleted: 0, errors: [err.message] };
    }
  } else if (winningCalendarRows.length > 0 && options.pushCalendar !== false) {
    try {
      calendarResult = pushCalendarRowsInternal_(ss, winningCalendarRows);
    } catch (err) {
      calendarResult = { pushed: 0, pulled: 0, deleted: 0, errors: [err.message] };
    }
  }

  // Return complete merged state across all tables
  const data = {};
  TABLE_NAMES.forEach((table) => {
    data[table] = readTable_(ss, table);
  });

  return {
    ok: true,
    data,
    stats: {
      merged: mergedStats,
      docs: docsResult,
      calendar: calendarResult,
    },
    serverTime: new Date().toISOString(),
    calendarTimeZone: getCalendarTimeZone_(),
  };
}

/** Single-table or single-record upsert with LWW merge. */
function handleUpsert_(payload) {
  const table = String(payload.table || '').trim();
  if (!SCHEMA[table]) {
    return { ok: false, error: 'Invalid table: ' + table, code: 'BAD_REQUEST' };
  }
  const incoming = Array.isArray(payload.records)
    ? payload.records
    : (payload.record ? [payload.record] : []);
  if (incoming.length === 0) {
    return { ok: false, error: 'No records provided.', code: 'BAD_REQUEST' };
  }

  const ss = getSpreadsheet_();
  const result = mergeTableLww_(ss, table, incoming);

  let docInfo = null;
  if (table === 'JournalMeta' && result.applied.length > 0 && payload.syncDoc !== false) {
    const docIdUpdates = [];
    const errors = [];
    result.applied.forEach((entry) => {
      try {
        if (entry.deleted) {
          removeJournalSectionFromDoc_(entry.date);
        } else {
          const r = upsertJournalEntryToDoc_(entry);
          if (r.docId && r.docId !== entry.docId) {
            docIdUpdates.push({ id: entry.id, docId: r.docId });
          }
          docInfo = r;
        }
      } catch (err) {
        errors.push(err.message);
      }
    });
    if (docIdUpdates.length > 0) patchJournalDocIds_(ss, docIdUpdates);
    if (errors.length > 0) docInfo = Object.assign(docInfo || {}, { errors });
  }

  return {
    ok: true,
    table,
    applied: result.applied.length,
    records: result.allRecords,
    doc: docInfo,
    serverTime: new Date().toISOString(),
  };
}

// ============================================================================
// 4. GOOGLE SHEETS BATCH READ / LWW MERGE ENGINE
// ============================================================================

function getSpreadsheet_() {
  const props = PropertiesService.getScriptProperties();
  return getOrCreateSpreadsheet_(props);
}

function filterValidTables_(requested) {
  if (!requested || requested.length === 0) return TABLE_NAMES.slice();
  return requested
    .map((t) => String(t || '').trim())
    .filter((t) => Boolean(SCHEMA[t]));
}

/** Reads an entire tab into normalized JS objects in a single API call. */
function readTable_(ss, tableName) {
  const schema = SCHEMA[tableName];
  const sheet = ensureSheetSchema_(ss, tableName, schema);
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];

  const tz = getCalendarTimeZone_();
  const values = sheet.getRange(2, 1, lastRow - 1, schema.headers.length).getValues();
  const records = [];

  for (let i = 0; i < values.length; i++) {
    const row = values[i];
    const pkVal = String(row[0] === null || row[0] === undefined ? '' : row[0]).trim();
    if (!pkVal) continue;
    records.push(rowToRecord_(row, schema, tz));
  }
  return records;
}

/**
 * Merges incoming records into a sheet using strict Last-Write-Wins on `updatedAt`.
 * Reads once, merges in memory, writes back in one batch call.
 */
function mergeTableLww_(ss, tableName, incomingRecords) {
  const schema = SCHEMA[tableName];
  const sheet = ensureSheetSchema_(ss, tableName, schema);
  const pkField = schema.key;
  const tz = getCalendarTimeZone_();

  const existingRecords = readTable_(ss, tableName);
  const recordMap = new Map();
  const order = [];

  existingRecords.forEach((rec) => {
    const key = String(rec[pkField] || '').trim();
    if (!key) return;
    recordMap.set(key, rec);
    order.push(key);
  });

  const applied = [];
  let dirty = false;

  incomingRecords.forEach((raw) => {
    if (!raw || typeof raw !== 'object') return;
    const normalized = normalizeIncomingRecord_(raw, schema);
    const key = String(normalized[pkField] || '').trim();
    if (!key) return;

    const existing = recordMap.get(key);
    if (!existing) {
      recordMap.set(key, normalized);
      order.push(key);
      applied.push(normalized);
      dirty = true;
    } else {
      const incomingTs = parseTimestampMs_(normalized.updatedAt);
      const existingTs = parseTimestampMs_(existing.updatedAt);
      if (incomingTs > existingTs) {
        if (tableName === 'CalendarEvents' && !normalized.googleEventId && existing.googleEventId) {
          normalized.googleEventId = existing.googleEventId;
        }
        if (tableName === 'Tasks' && !normalized.googleTaskId && existing.googleTaskId) {
          normalized.googleTaskId = existing.googleTaskId;
        }
        if (tableName === 'JournalMeta' && !normalized.docId && existing.docId && normalized.date === existing.date) {
          normalized.docId = existing.docId;
        }
        recordMap.set(key, normalized);
        applied.push(normalized);
        dirty = true;
      }
    }
  });

  const allRecords = order.map((k) => recordMap.get(k));

  if (dirty) {
    writeTableBatch_(sheet, schema, allRecords, tz);
  }

  return { applied, allRecords, dirty };
}

/** Overwrites data rows (row 2+) in a single `setValues()` batch with text formatting. */
function writeTableBatch_(sheet, schema, records) {
  const colCount = schema.headers.length;
  const existingDataRows = Math.max(0, sheet.getLastRow() - 1);

  if (records.length === 0) {
    if (existingDataRows > 0) {
      sheet.getRange(2, 1, existingDataRows, colCount).clearContent();
    }
    return;
  }

  // Ensure enough rows exist before formatting
  const neededMaxRow = records.length + 1;
  if (sheet.getMaxRows() < neededMaxRow) {
    sheet.insertRowsAfter(sheet.getMaxRows(), neededMaxRow - sheet.getMaxRows());
  }

  applyTextColumnFormats_(sheet, schema, 2, records.length);

  const matrix = records.map((rec) => recordToRow_(rec, schema));
  sheet.getRange(2, 1, matrix.length, colCount).setValues(matrix);

  // Clear leftover trailing rows if record count shrank
  if (existingDataRows > matrix.length) {
    sheet.getRange(2 + matrix.length, 1, existingDataRows - matrix.length, colCount).clearContent();
  }
}

/** Patches only the `docId` column on JournalMeta rows without touching `updatedAt`. */
function patchJournalDocIds_(ss, updates) {
  const schema = SCHEMA.JournalMeta;
  const sheet = ensureSheetSchema_(ss, 'JournalMeta', schema);
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return;

  const idColIdx = schema.headers.indexOf('id');
  const docColIdx = schema.headers.indexOf('docId');
  const lookup = new Map();
  updates.forEach((u) => lookup.set(String(u.id), String(u.docId)));

  const ids = sheet.getRange(2, idColIdx + 1, lastRow - 1, 1).getValues();
  const docRange = sheet.getRange(2, docColIdx + 1, lastRow - 1, 1);
  const docVals = docRange.getValues();
  let changed = false;

  for (let i = 0; i < ids.length; i++) {
    const id = String(ids[i][0] || '').trim();
    if (lookup.has(id)) {
      const nextDocId = lookup.get(id);
      if (String(docVals[i][0] || '') !== nextDocId) {
        docVals[i][0] = nextDocId;
        changed = true;
      }
    }
  }
  if (changed) {
    docRange.setNumberFormat('@').setValues(docVals);
  }
}

function rowToRecord_(row, schema, tz) {
  const rec = {};
  schema.headers.forEach((col, idx) => {
    const val = row[idx];
    if (schema.boolCols.indexOf(col) !== -1) {
      rec[col] = toBool_(val);
    } else if (schema.numCols.indexOf(col) !== -1) {
      rec[col] = (val === '' || val === null || val === undefined) ? '' : toNum_(val);
    } else if (val instanceof Date) {
      rec[col] = formatSheetDateFallback_(val, col, tz);
    } else {
      rec[col] = (val === null || val === undefined) ? '' : String(val);
    }
  });
  return rec;
}

function recordToRow_(rec, schema) {
  return schema.headers.map((col) => {
    const val = rec[col];
    if (schema.boolCols.indexOf(col) !== -1) {
      return toBool_(val);
    }
    if (schema.numCols.indexOf(col) !== -1) {
      return (val === '' || val === null || val === undefined) ? '' : toNum_(val);
    }
    if (val === null || val === undefined) return '';
    return String(val);
  });
}

function normalizeIncomingRecord_(raw, schema) {
  const out = {};
  schema.headers.forEach((col) => {
    const val = raw[col];
    if (schema.boolCols.indexOf(col) !== -1) {
      out[col] = toBool_(val);
    } else if (schema.numCols.indexOf(col) !== -1) {
      out[col] = (val === '' || val === null || val === undefined) ? '' : toNum_(val);
    } else if (schema.jsonCols.indexOf(col) !== -1) {
      if (typeof val === 'string') {
        out[col] = val;
      } else if (val !== null && val !== undefined) {
        out[col] = JSON.stringify(val);
      } else {
        out[col] = '[]';
      }
    } else {
      out[col] = (val === null || val === undefined) ? '' : String(val);
    }
  });

  if (!out.updatedAt) {
    out.updatedAt = new Date().toISOString();
  }
  return out;
}

function formatSheetDateFallback_(dateObj, colName, tz) {
  if (colName === 'updatedAt' || colName === 'completedAt') {
    return dateObj.toISOString();
  }
  if (colName === 'startTime' || colName === 'endTime') {
    return Utilities.formatDate(dateObj, tz, 'HH:mm');
  }
  if (colName === 'date' || colName === 'dueDate' || colName === 'targetDate') {
    return Utilities.formatDate(dateObj, tz, 'yyyy-MM-dd');
  }
  return dateObj.toISOString();
}

function parseTimestampMs_(val) {
  if (!val) return 0;
  const ms = Date.parse(String(val));
  return isNaN(ms) ? 0 : ms;
}

function toBool_(v) {
  if (v === true || v === 1) return true;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    return s === 'true' || s === '1' || s === 'yes';
  }
  return false;
}

function toNum_(v) {
  const n = Number(v);
  return isNaN(n) ? 0 : n;
}

// ============================================================================
// 5. GOOGLE DRIVE MEDIA UPLOAD (VISION BOARD & JOURNAL PHOTOS)
// ============================================================================

/**
 * Accepts `{ base64, mimeType, fileName, folder }`.
 * Handles both raw base64 and `data:image/...;base64,...` data URLs.
 * Returns a reliable embed URL (`thumbnail?id=...&sz=w1200`) plus alternates.
 */
function handleUploadImage_(payload) {
  const props = PropertiesService.getScriptProperties();
  let rawBase64 = String(payload.base64 || payload.data || '').trim();
  let mimeType = String(payload.mimeType || 'image/jpeg').trim().toLowerCase();

  // Strip data URL prefix if present
  const dataUrlMatch = rawBase64.match(/^data:([^;]+);base64,([\s\S]+)$/);
  if (dataUrlMatch) {
    mimeType = dataUrlMatch[1].toLowerCase();
    rawBase64 = dataUrlMatch[2];
  }
  rawBase64 = rawBase64.replace(/\s+/g, '');

  if (!rawBase64) {
    return { ok: false, error: 'Missing base64 image data.', code: 'BAD_REQUEST' };
  }

  if (!ALLOWED_IMAGE_MIMES[mimeType]) {
    return {
      ok: false,
      error: 'Unsupported image MIME type: ' + mimeType + '. Allowed: JPEG, PNG, WebP, GIF.',
      code: 'BAD_MEDIA_TYPE',
    };
  }

  // Approximate decoded byte size before allocating blob
  const approxBytes = Math.floor((rawBase64.length * 3) / 4);
  if (approxBytes > LIMITS.MAX_IMAGE_BYTES) {
    return {
      ok: false,
      error: 'Image exceeds 5 MB limit after compression.',
      code: 'PAYLOAD_TOO_LARGE',
    };
  }

  const ext = ALLOWED_IMAGE_MIMES[mimeType];
  const baseName = sanitizeFileName_(payload.fileName || payload.filename || ('lifeos_' + Date.now()));
  const finalName = baseName.toLowerCase().endsWith('.' + ext) ? baseName : (baseName + '.' + ext);

  const bytes = Utilities.base64Decode(rawBase64);
  if (bytes.length > LIMITS.MAX_IMAGE_BYTES) {
    return { ok: false, error: 'Image exceeds 5 MB limit.', code: 'PAYLOAD_TOO_LARGE' };
  }

  const blob = Utilities.newBlob(bytes, mimeType, finalName);
  const mediaFolder = getOrCreateFolder_(props, PROP_KEYS.MEDIA_FOLDER_ID, NAMES.MEDIA_FOLDER);
  const file = mediaFolder.createFile(blob);
  const fileId = file.getId();

  let publicWarning = null;
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (shareErr) {
    publicWarning = 'Could not set public link sharing (check Workspace policy): ' + shareErr.message;
  }

  // `thumbnail?id=...&sz=w1200` renders reliably inside <img> tags across browsers
  const url = 'https://drive.google.com/thumbnail?id=' + fileId + '&sz=w1200';
  const directUrl = 'https://lh3.googleusercontent.com/d/' + fileId + '=w1200';
  const viewUrl = file.getUrl();

  return {
    ok: true,
    fileId,
    name: finalName,
    mimeType,
    sizeBytes: bytes.length,
    url,
    directUrl,
    viewUrl,
    warning: publicWarning,
  };
}

/** Trashes a Drive file ONLY if it resides inside `2027_LifeOS_Media`. */
function handleDeleteMedia_(payload) {
  const fileId = String(payload.fileId || '').trim();
  if (!fileId) return { ok: false, error: 'Missing fileId.', code: 'BAD_REQUEST' };

  const props = PropertiesService.getScriptProperties();
  const mediaFolder = getOrCreateFolder_(props, PROP_KEYS.MEDIA_FOLDER_ID, NAMES.MEDIA_FOLDER);
  const mediaFolderId = mediaFolder.getId();

  let file;
  try {
    file = DriveApp.getFileById(fileId);
  } catch (err) {
    return { ok: false, error: 'File not found.', code: 'NOT_FOUND' };
  }

  const parents = file.getParents();
  let isOwned = false;
  while (parents.hasNext()) {
    if (parents.next().getId() === mediaFolderId) {
      isOwned = true;
      break;
    }
  }

  if (!isOwned) {
    return {
      ok: false,
      error: 'Refusing to delete file outside 2027_LifeOS_Media.',
      code: 'FORBIDDEN',
    };
  }

  file.setTrashed(true);
  return { ok: true, fileId, trashed: true };
}

function sanitizeFileName_(name) {
  return String(name || 'photo')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80) || ('lifeos_' + Date.now());
}

// ============================================================================
// 6. MONTHLY GOOGLE DOCS JOURNAL WRITER (`2027_Journal_YYYY-MM`)
// ============================================================================

/** Manual trigger to rebuild/sync a single entry or entire month's Doc. */
function handleSyncJournalDoc_(payload) {
  const ss = getSpreadsheet_();
  const allEntries = readTable_(ss, 'JournalMeta');

  if (payload.date) {
    const target = allEntries.find((e) => e.date === payload.date && !e.deleted);
    if (!target) {
      removeJournalSectionFromDoc_(payload.date);
      return { ok: true, action: 'removed', date: payload.date };
    }
    const res = upsertJournalEntryToDoc_(target);
    patchJournalDocIds_(ss, [{ id: target.id, docId: res.docId }]);
    return { ok: true, action: 'updated', date: target.date, docId: res.docId, docUrl: res.docUrl };
  }

  const month = String(payload.month || '').trim(); // YYYY-MM
  const matching = allEntries
    .filter((e) => !e.deleted && e.date && (!month || e.date.slice(0, 7) === month))
    .sort((a, b) => a.date.localeCompare(b.date));

  const docIdUpdates = [];
  let lastDoc = null;
  matching.forEach((entry) => {
    lastDoc = upsertJournalEntryToDoc_(entry);
    docIdUpdates.push({ id: entry.id, docId: lastDoc.docId });
  });
  if (docIdUpdates.length > 0) patchJournalDocIds_(ss, docIdUpdates);

  return {
    ok: true,
    syncedCount: matching.length,
    docId: lastDoc ? lastDoc.docId : null,
    docUrl: lastDoc ? lastDoc.docUrl : null,
  };
}

/** Finds or creates `2027_Journal_YYYY-MM` inside `2027_LifeOS_Journals`. */
function getOrCreateMonthlyJournalDoc_(yearMonth) {
  const props = PropertiesService.getScriptProperties();
  const folder = getOrCreateFolder_(props, PROP_KEYS.JOURNALS_FOLDER_ID, NAMES.JOURNALS_FOLDER);
  const docName = NAMES.JOURNAL_DOC_PREFIX + yearMonth;

  const files = folder.getFilesByName(docName);
  while (files.hasNext()) {
    const file = files.next();
    if (!file.isTrashed() && file.getMimeType() === MimeType.GOOGLE_DOCS) {
      return DocumentApp.openById(file.getId());
    }
  }

  // Create fresh Doc and move it into `2027_LifeOS_Journals`
  const doc = DocumentApp.create(docName);
  const docFile = DriveApp.getFileById(doc.getId());
  docFile.moveTo(folder);

  const body = doc.getBody();
  body.setMarginTop(48).setMarginBottom(48).setMarginLeft(54).setMarginRight(54);
  const title = body.appendParagraph('2027 Life OS Journal — ' + formatMonthLabel_(yearMonth));
  title.setHeading(DocumentApp.ParagraphHeading.HEADING1);
  title.setSpacingAfter(6);

  const subtitle = body.appendParagraph('Automatically synced from 2027 Life OS');
  subtitle.setForegroundColor('#64748B').setFontSize(10).setSpacingAfter(12);
  body.appendHorizontalRule();
  doc.saveAndClose();

  return DocumentApp.openById(doc.getId());
}

/** Inserts or replaces a single date's formatted section chronologically. */
function upsertJournalEntryToDoc_(entry) {
  const dateStr = String(entry.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new Error('Invalid journal date format (expected YYYY-MM-DD): ' + dateStr);
  }

  const yearMonth = dateStr.slice(0, 7);
  const doc = getOrCreateMonthlyJournalDoc_(yearMonth);
  const body = doc.getBody();

  // Remove existing section for this date if present (safe around last-paragraph rule)
  const existingBounds = findDateSectionBounds_(body, dateStr);
  let insertIdx = -1;
  if (existingBounds) {
    insertIdx = existingBounds.start;
    removeBodyRangeSafely_(body, existingBounds.start, existingBounds.end);
  } else {
    insertIdx = findChronologicalInsertIndex_(body, dateStr);
  }

  insertJournalSectionAt_(body, insertIdx, entry);
  doc.saveAndClose();

  return { docId: doc.getId(), docUrl: doc.getUrl() };
}

/** Deletes a date's section from its monthly Doc if the entry is tombstoned. */
function removeJournalSectionFromDoc_(dateStr) {
  const cleanDate = String(dateStr || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return;

  const props = PropertiesService.getScriptProperties();
  const folder = getOrCreateFolder_(props, PROP_KEYS.JOURNALS_FOLDER_ID, NAMES.JOURNALS_FOLDER);
  const docName = NAMES.JOURNAL_DOC_PREFIX + cleanDate.slice(0, 7);
  const files = folder.getFilesByName(docName);
  if (!files.hasNext()) return;

  const file = files.next();
  if (file.isTrashed()) return;

  const doc = DocumentApp.openById(file.getId());
  const body = doc.getBody();
  const bounds = findDateSectionBounds_(body, cleanDate);
  if (bounds) {
    removeBodyRangeSafely_(body, bounds.start, bounds.end);
    doc.saveAndClose();
  }
}

/** Returns { start, end } (inclusive start, exclusive end) for an H2 date section. */
function findDateSectionBounds_(body, dateStr) {
  const count = body.getNumChildren();
  let start = -1;

  for (let i = 0; i < count; i++) {
    const child = body.getChild(i);
    if (child.getType() !== DocumentApp.ElementType.PARAGRAPH) continue;
    const p = child.asParagraph();
    const heading = p.getHeading();
    const text = p.getText().trim();

    if (start === -1) {
      if (heading === DocumentApp.ParagraphHeading.HEADING2 && startsWithDate_(text, dateStr)) {
        start = i;
      }
    } else if (
      heading === DocumentApp.ParagraphHeading.HEADING2 ||
      heading === DocumentApp.ParagraphHeading.HEADING1
    ) {
      return { start, end: i };
    }
  }

  return start === -1 ? null : { start, end: count };
}

/** Finds where to insert a new date heading so entries stay in ascending date order. */
function findChronologicalInsertIndex_(body, dateStr) {
  const count = body.getNumChildren();
  for (let i = 0; i < count; i++) {
    const child = body.getChild(i);
    if (child.getType() !== DocumentApp.ElementType.PARAGRAPH) continue;
    const p = child.asParagraph();
    if (p.getHeading() !== DocumentApp.ParagraphHeading.HEADING2) continue;
    const match = p.getText().trim().match(/^(\d{4}-\d{2}-\d{2})/);
    if (match && match[1] > dateStr) {
      return i;
    }
  }
  return count;
}

function startsWithDate_(text, dateStr) {
  if (!text.startsWith(dateStr)) return false;
  if (text.length === dateStr.length) return true;
  const next = text.charAt(dateStr.length);
  return next === ' ' || next === '—' || next === '-' || next === ':';
}

/** Deletes children [start, end) while preserving Google Docs' trailing paragraph invariant. */
function removeBodyRangeSafely_(body, start, end) {
  const count = body.getNumChildren();
  if (end >= count) {
    // Always keep at least one empty trailing paragraph in the body
    body.appendParagraph('');
  }
  for (let i = end - 1; i >= start; i--) {
    if (body.getNumChildren() <= 1) break;
    try {
      body.removeChild(body.getChild(i));
    } catch (err) {
      // Defensive guard against Google Docs trailing-paragraph constraint
      if (i === body.getNumChildren() - 1) {
        body.getChild(i).asParagraph().clear();
      } else {
        throw err;
      }
    }
  }
}

/** Inserts a richly formatted journal section starting at `insertIdx`. */
function insertJournalSectionAt_(body, insertIdx, entry) {
  let cursor = Math.min(Math.max(0, insertIdx), body.getNumChildren());

  const insertPara = (text) => {
    const p = body.insertParagraph(cursor, text);
    cursor++;
    return p;
  };

  // Date Heading (H2)
  const heading = insertPara(formatJournalDateHeading_(entry.date));
  heading.setHeading(DocumentApp.ParagraphHeading.HEADING2);
  heading.setForegroundColor('#0F172A');
  heading.setSpacingBefore(14);
  heading.setSpacingAfter(4);

  // Meta line (Mood, Energy, Tags)
  const metaParts = [];
  if (entry.mood !== '' && entry.mood !== null && entry.mood !== undefined) {
    metaParts.push('Mood: ' + entry.mood + '/5');
  }
  if (entry.energy !== '' && entry.energy !== null && entry.energy !== undefined) {
    metaParts.push('Energy: ' + entry.energy + '/5');
  }
  const tags = safeParseJsonArray_(entry.tagsJson);
  if (tags.length > 0) {
    metaParts.push('Tags: ' + tags.map((t) => (String(t).startsWith('#') ? t : '#' + t)).join(' '));
  }
  if (metaParts.length > 0) {
    const metaPara = insertPara(metaParts.join('  •  '));
    metaPara.setFontSize(10).setForegroundColor('#475569').setSpacingAfter(8);
    metaPara.editAsText().setBold(false);
  }

  // Structured sections
  const sections = [
    { label: 'Top Wins', content: entry.wins },
    { label: 'Gratitude', content: entry.gratitude },
    { label: 'Reflection & Lessons', content: entry.reflection },
    { label: 'Notes', content: entry.notes },
  ];

  sections.forEach((sec) => {
    const txt = String(sec.content || '').trim();
    if (!txt) return;
    const lbl = insertPara(sec.label);
    lbl.setFontSize(10.5).setForegroundColor('#334155').setSpacingBefore(6).setSpacingAfter(2);
    lbl.editAsText().setBold(true);

    const val = insertPara(txt);
    val.setFontSize(10.5).setForegroundColor('#1E293B').setSpacingAfter(6);
    val.editAsText().setBold(false);
  });

  // Optional Photo link
  const photoUrl = String(entry.photoDriveUrl || '').trim();
  if (photoUrl) {
    const photoLine = insertPara('Photo: Open attached image');
    photoLine.setFontSize(10).setForegroundColor('#2563EB').setSpacingBefore(4).setSpacingAfter(8);
    const t = photoLine.editAsText();
    t.setBold(false);
    t.setLinkUrl(7, t.getText().length - 1, photoUrl);
  }

  // Section divider (inserted using paragraph append/insert)
  const sep = body.insertHorizontalRule(cursor);
  if (sep) cursor++;
}

function formatJournalDateHeading_(dateStr) {
  const tz = getCalendarTimeZone_();
  const d = Utilities.parseDate(dateStr + ' 12:00', tz, 'yyyy-MM-dd HH:mm');
  return dateStr + ' — ' + Utilities.formatDate(d, tz, 'EEEE, MMM d');
}

function formatMonthLabel_(yearMonth) {
  const tz = getCalendarTimeZone_();
  const d = Utilities.parseDate(yearMonth + '-01 12:00', tz, 'yyyy-MM-dd HH:mm');
  return Utilities.formatDate(d, tz, 'MMMM yyyy');
}

function safeParseJsonArray_(val) {
  if (Array.isArray(val)) return val;
  if (!val) return [];
  try {
    const parsed = JSON.parse(String(val));
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

// ============================================================================
// 7. TWO-WAY GOOGLE CALENDAR SYNC (`CalendarApp`)
// ============================================================================

function handleCalendarSync_(payload) {
  const ss = getSpreadsheet_();
  const stats = runCalendarSyncInternal_(ss, {
    startDate: payload.startDate,
    endDate: payload.endDate,
  });
  return {
    ok: true,
    stats,
    CalendarEvents: readTable_(ss, 'CalendarEvents'),
    calendarTimeZone: getCalendarTimeZone_(),
    serverTime: new Date().toISOString(),
  };
}

/**
 * Full two-way sync:
 *   1. Pushes app-created/modified/deleted events to the primary Google Calendar.
 *   2. Pulls events within [startDate, endDate] (default: -30d to +60d) and merges
 *      changes back into `CalendarEvents` via timestamps.
 *   3. Soft-deletes pulled Google events that disappeared from Google Calendar.
 */
function runCalendarSyncInternal_(ss, options) {
  const cal = CalendarApp.getDefaultCalendar();
  const tz = cal.getTimeZone() || Session.getScriptTimeZone();
  const nowIso = new Date().toISOString();

  const windowBounds = resolveCalendarWindow_(options && options.startDate, options && options.endDate, tz);
  const rows = readTable_(ss, 'CalendarEvents');
  const byId = new Map();
  const byGoogleKey = new Map(); // handles recurring events with `${googleEventId}_${date}`

  rows.forEach((r) => {
    byId.set(r.id, r);
    if (r.googleEventId) {
      byGoogleKey.set(r.googleEventId + '|' + r.date, r);
      if (!byGoogleKey.has(r.googleEventId)) {
        byGoogleKey.set(r.googleEventId, r);
      }
    }
  });

  const stats = { pushed: 0, pulled: 0, deleted: 0, errors: [] };
  let dirty = false;

  // STEP 1: Push app-originated changes (and edited non-recurring Google events) to Google Calendar
  rows.forEach((row) => {
    const isRecurringOccurrence = /_\d{4}-\d{2}-\d{2}$/.test(String(row.id || ''));
    const canPush = row.source === 'app' || !row.googleEventId || !isRecurringOccurrence;
    if (!canPush) return;

    try {
      const changed = pushSingleRowToGoogle_(cal, tz, row);
      if (changed) {
        stats.pushed++;
        dirty = true;
      }
    } catch (err) {
      stats.errors.push('Push [' + row.title + ']: ' + err.message);
    }
  });

  // STEP 2: Pull events from Google Calendar within window
  const gEvents = cal.getEvents(windowBounds.start, windowBounds.end);
  const seenRowIds = new Set();

  gEvents.forEach((ev) => {
    try {
      const gId = ev.getId();
      const start = ev.getStartTime();
      const end = ev.getEndTime();
      const isAllDay = ev.isAllDayEvent();
      const dateStr = Utilities.formatDate(start, tz, 'yyyy-MM-dd');
      const startTime = isAllDay ? '' : Utilities.formatDate(start, tz, 'HH:mm');
      const endTime = isAllDay ? '' : Utilities.formatDate(end, tz, 'HH:mm');
      const evUpdatedMs = ev.getLastUpdated() ? ev.getLastUpdated().getTime() : Date.now();
      const evUpdatedIso = new Date(evUpdatedMs).toISOString();
      const title = String(ev.getTitle() || '(Untitled)');
      const notes = String(ev.getDescription() || '');

      const lifeosTagId = safeGetEventTag_(ev, 'lifeosId');
      const compositeKey = gId + '|' + dateStr;

      let existing = (lifeosTagId && byId.get(lifeosTagId))
        || byGoogleKey.get(compositeKey)
        || (!ev.isRecurringEvent() ? byGoogleKey.get(gId) : null);

      if (!existing) {
        const deterministicId = ev.isRecurringEvent()
          ? 'gcal_' + sanitizeId_(gId) + '_' + dateStr
          : 'gcal_' + sanitizeId_(gId);

        existing = byId.get(deterministicId) || null;
        if (!existing) {
          const newRow = {
            id: deterministicId,
            googleEventId: gId,
            title,
            date: dateStr,
            startTime,
            endTime,
            notes,
            source: 'google',
            updatedAt: evUpdatedIso,
            deleted: false,
          };
          rows.push(newRow);
          byId.set(newRow.id, newRow);
          byGoogleKey.set(compositeKey, newRow);
          seenRowIds.add(newRow.id);
          stats.pulled++;
          dirty = true;
          return;
        }
      }

      seenRowIds.add(existing.id);

      // Merge Google changes into sheet row if Google version is newer
      const rowUpdatedMs = parseTimestampMs_(existing.updatedAt);
      if (evUpdatedMs > rowUpdatedMs + 1000) { // 1s tolerance for rounding
        const fieldsChanged =
          existing.title !== title ||
          existing.date !== dateStr ||
          existing.startTime !== startTime ||
          existing.endTime !== endTime ||
          existing.notes !== notes ||
          existing.deleted === true;

        if (fieldsChanged) {
          existing.title = title;
          existing.date = dateStr;
          existing.startTime = startTime;
          existing.endTime = endTime;
          existing.notes = notes;
          existing.deleted = false;
          existing.updatedAt = evUpdatedIso;
          stats.pulled++;
          dirty = true;
        }
      }
    } catch (err) {
      stats.errors.push('Pull event error: ' + err.message);
    }
  });

  // STEP 3: Soft-delete Google-sourced rows inside the window that no longer exist on Google Calendar
  rows.forEach((row) => {
    if (row.source !== 'google' || row.deleted || !row.googleEventId || !row.date) return;
    if (row.date >= windowBounds.startStr && row.date <= windowBounds.endStr) {
      if (!seenRowIds.has(row.id)) {
        row.deleted = true;
        row.updatedAt = nowIso;
        stats.deleted++;
        dirty = true;
      }
    }
  });

  if (dirty) {
    writeTableBatch_(ensureSheetSchema_(ss, 'CalendarEvents', SCHEMA.CalendarEvents), SCHEMA.CalendarEvents, rows);
  }

  return stats;
}

/** Pushes only a subset of recently modified CalendarEvents rows (fast path during sync). */
function pushCalendarRowsInternal_(ss, updatedRows) {
  const cal = CalendarApp.getDefaultCalendar();
  const tz = cal.getTimeZone() || Session.getScriptTimeZone();
  const allRows = readTable_(ss, 'CalendarEvents');
  const byId = new Map();
  allRows.forEach((r) => byId.set(r.id, r));

  const stats = { pushed: 0, pulled: 0, deleted: 0, errors: [] };
  let dirty = false;

  updatedRows.forEach((u) => {
    const row = byId.get(u.id);
    if (!row) return;
    const isRecurringOccurrence = /_\d{4}-\d{2}-\d{2}$/.test(String(row.id || ''));
    const canPush = row.source === 'app' || !row.googleEventId || !isRecurringOccurrence;
    if (!canPush) return;
    try {
      if (pushSingleRowToGoogle_(cal, tz, row)) {
        stats.pushed++;
        dirty = true;
      }
    } catch (err) {
      stats.errors.push('Push [' + row.title + ']: ' + err.message);
    }
  });

  if (dirty) {
    writeTableBatch_(ensureSheetSchema_(ss, 'CalendarEvents', SCHEMA.CalendarEvents), SCHEMA.CalendarEvents, allRows);
  }
  return stats;
}

/** Creates, updates, or deletes a single CalendarEvents row on Google Calendar. */
function pushSingleRowToGoogle_(cal, tz, row) {
  if (!row.date || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) return false;

  // Handle deletion
  if (row.deleted) {
    if (!row.googleEventId) return false;
    const ev = cal.getEventById(row.googleEventId);
    if (ev) {
      ev.deleteEvent();
      return true;
    }
    return false;
  }

  const times = buildEventTimes_(row.date, row.startTime, row.endTime, tz);
  const title = String(row.title || '2027 Life OS Event');
  const notes = String(row.notes || '');

  // Update existing Google Calendar event if linked
  if (row.googleEventId) {
    const ev = cal.getEventById(row.googleEventId);
    if (!ev) {
      // Event was deleted directly in Google Calendar; soft-delete locally instead of resurrecting it
      row.deleted = true;
      row.updatedAt = new Date().toISOString();
      return true;
    }
    const evUpdatedMs = ev.getLastUpdated() ? ev.getLastUpdated().getTime() : 0;
    const rowUpdatedMs = parseTimestampMs_(row.updatedAt);
    if (rowUpdatedMs <= evUpdatedMs + 1000) {
      return false; // Google is already up to date or newer
    }
    ev.setTitle(title);
    ev.setDescription(notes);
    if (times.isAllDay) {
      ev.setAllDayDate(times.start);
    } else {
      ev.setTime(times.start, times.end);
    }
    safeSetEventTag_(ev, 'lifeosId', row.id);
    return true;
  }

  // Create new Google Calendar event
  let created;
  if (times.isAllDay) {
    created = cal.createAllDayEvent(title, times.start, { description: notes });
  } else {
    created = cal.createEvent(title, times.start, times.end, { description: notes });
  }
  safeSetEventTag_(created, 'lifeosId', row.id);
  row.googleEventId = created.getId();
  row.source = 'app';
  return true;
}

function buildEventTimes_(dateStr, startTime, endTime, tz) {
  const cleanStart = String(startTime || '').trim();
  const cleanEnd = String(endTime || '').trim();

  if (!cleanStart || !/^\d{2}:\d{2}$/.test(cleanStart)) {
    const d = Utilities.parseDate(dateStr + ' 00:00', tz, 'yyyy-MM-dd HH:mm');
    return { isAllDay: true, start: d, end: d };
  }

  const start = Utilities.parseDate(dateStr + ' ' + cleanStart, tz, 'yyyy-MM-dd HH:mm');
  let end;
  if (cleanEnd && /^\d{2}:\d{2}$/.test(cleanEnd)) {
    end = Utilities.parseDate(dateStr + ' ' + cleanEnd, tz, 'yyyy-MM-dd HH:mm');
  }
  if (!end || end.getTime() <= start.getTime()) {
    end = new Date(start.getTime() + LIMITS.DEFAULT_EVENT_DURATION_MIN * 60000);
  }
  return { isAllDay: false, start, end };
}

function resolveCalendarWindow_(startDate, endDate, tz) {
  const now = new Date();
  let start;
  let end;

  if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
    start = Utilities.parseDate(startDate + ' 00:00', tz, 'yyyy-MM-dd HH:mm');
  } else {
    start = new Date(now.getTime() - LIMITS.CALENDAR_LOOKBACK_DAYS * 86400000);
    start = Utilities.parseDate(Utilities.formatDate(start, tz, 'yyyy-MM-dd') + ' 00:00', tz, 'yyyy-MM-dd HH:mm');
  }

  if (endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    end = Utilities.parseDate(endDate + ' 23:59', tz, 'yyyy-MM-dd HH:mm');
  } else {
    end = new Date(now.getTime() + LIMITS.CALENDAR_LOOKAHEAD_DAYS * 86400000);
    end = Utilities.parseDate(Utilities.formatDate(end, tz, 'yyyy-MM-dd') + ' 23:59', tz, 'yyyy-MM-dd HH:mm');
  }

  return {
    start,
    end,
    startStr: Utilities.formatDate(start, tz, 'yyyy-MM-dd'),
    endStr: Utilities.formatDate(end, tz, 'yyyy-MM-dd'),
  };
}

function safeGetEventTag_(ev, key) {
  try {
    return ev.getTag(key) || '';
  } catch (e) {
    return '';
  }
}

function safeSetEventTag_(ev, key, value) {
  try {
    ev.setTag(key, String(value));
  } catch (e) {
    // Ignore if tag API unavailable on specific calendar type
  }
}

function sanitizeId_(id) {
  return String(id || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
}

function getCalendarTimeZone_() {
  try {
    return CalendarApp.getDefaultCalendar().getTimeZone() || Session.getScriptTimeZone() || 'UTC';
  } catch (e) {
    return Session.getScriptTimeZone() || 'UTC';
  }
}

// ============================================================================
// 7B. TWO-WAY GOOGLE TASKS SYNC (`Tasks` Advanced Service)
// ============================================================================

function isTasksApiAvailable_() {
  return (
    typeof Tasks !== 'undefined' &&
    Tasks &&
    typeof Tasks.Tasklists !== 'undefined' &&
    typeof Tasks.Tasks !== 'undefined'
  );
}

function isTasksApiDisabledError_(err) {
  const msg = String((err && err.message) || err || '').toLowerCase();
  return (
    msg.indexOf('tasks is not defined') !== -1 ||
    msg.indexOf('tasks api has not been used') !== -1 ||
    msg.indexOf('is not enabled') !== -1 ||
    msg.indexOf('access not configured') !== -1
  );
}

function isNotFoundTasksError_(err) {
  const msg = String((err && err.message) || err || '').toLowerCase();
  return (
    msg.indexOf('not found') !== -1 ||
    msg.indexOf('404') !== -1 ||
    msg.indexOf('deleted') !== -1 ||
    msg.indexOf('invalid task id') !== -1
  );
}

function resolveGoogleTaskListId_(props) {
  const configured = (props.getProperty(PROP_KEYS.GOOGLE_TASK_LIST_ID) || '').trim();
  if (configured) return configured;

  const listRes = Tasks.Tasklists.list({ maxResults: 100 });
  const lists = (listRes && listRes.items) || [];
  if (lists.length > 0 && lists[0].id) {
    return String(lists[0].id);
  }
  return '@default';
}

function fetchAllGoogleTasks_(taskListId) {
  const all = [];
  let pageToken = null;
  let guard = 0;

  do {
    const params = {
      maxResults: 100,
      showCompleted: true,
      showDeleted: true,
      showHidden: true,
    };
    if (pageToken) params.pageToken = pageToken;

    const res = Tasks.Tasks.list(taskListId, params);
    const items = (res && res.items) || [];
    for (let i = 0; i < items.length; i++) {
      if (items[i] && items[i].id) all.push(items[i]);
    }
    pageToken = (res && res.nextPageToken) || null;
    guard++;
  } while (pageToken && guard < 50);

  return all;
}

function dateStrToRfc3339_(dateStr) {
  const s = String(dateStr || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  return s + 'T00:00:00.000Z';
}

function rfc3339ToDateStr_(rfc) {
  const s = String(rfc || '').trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

function buildGoogleTaskPayload_(row) {
  const body = {
    title: String(row.title || 'Untitled Task').trim() || 'Untitled Task',
    status: row.completed ? 'completed' : 'needsAction',
  };
  if (row.notes !== undefined && row.notes !== null && String(row.notes).trim()) {
    body.notes = String(row.notes).trim();
  }
  const due = dateStrToRfc3339_(row.dueDate);
  if (due) {
    body.due = due;
  } else {
    body.due = null;
  }
  if (row.completed) {
    body.completed = row.completedAt && !isNaN(Date.parse(row.completedAt))
      ? new Date(row.completedAt).toISOString()
      : new Date().toISOString();
  } else {
    body.completed = null;
  }
  return body;
}

function sanitizeGoogleTaskLocalId_(googleTaskId) {
  return 'gt_' + String(googleTaskId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
}

/**
 * Full two-way LWW mirroring between the `Tasks` sheet and Google Tasks.
 * Accepts optional `{ tasks: [...localTaskRows] }` to merge client edits first.
 */
function handleSyncGoogleTasks_(payload) {
  if (!isTasksApiAvailable_()) {
    return {
      ok: false,
      error: 'Google Tasks API is not enabled. In Apps Script, open Services (+), add "Tasks API", and redeploy the Web App.',
      code: 'TASKS_API_DISABLED',
    };
  }

  const props = PropertiesService.getScriptProperties();
  const ss = getWorkspaceSpreadsheet_(props);
  const nowIso = new Date().toISOString();
  const stats = { pushed: 0, insertedRemote: 0, patchedRemote: 0, removedRemote: 0, pulled: 0, deleted: 0, errors: [] };

  // Merge any incoming dirty/local client tasks first so offline edits participate in LWW
  const incomingClientTasks = payload && Array.isArray(payload.tasks) ? payload.tasks : [];
  if (incomingClientTasks.length > 0) {
    mergeTableLww_(ss, 'Tasks', incomingClientTasks);
  }

  let taskListId;
  let remoteItems;
  try {
    taskListId = resolveGoogleTaskListId_(props);
    remoteItems = fetchAllGoogleTasks_(taskListId);
  } catch (err) {
    if (isTasksApiDisabledError_(err)) {
      return {
        ok: false,
        error: 'Google Tasks API is not enabled. In Apps Script, open Services (+), add "Tasks API", and redeploy the Web App.',
        code: 'TASKS_API_DISABLED',
      };
    }
    return {
      ok: false,
      error: 'Failed to read Google Tasks: ' + ((err && err.message) || String(err)),
      code: 'TASKS_API_ERROR',
    };
  }

  const remoteById = new Map();
  remoteItems.forEach((item) => remoteById.set(String(item.id), item));

  const rows = readTable_(ss, 'Tasks');
  const localByGoogleId = new Map();
  rows.forEach((row) => {
    const gId = String(row.googleTaskId || '').trim();
    if (gId) localByGoogleId.set(gId, row);
  });

  const changedIds = new Set();
  const markChanged = (row) => {
    if (row && row.id) changedIds.add(row.id);
  };
  let sheetDirty = false;

  // STEP 1: PUSH (App -> Google Tasks)
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const gId = String(row.googleTaskId || '').trim();

    try {
      if (!row.deleted && !gId) {
        // New local task without googleTaskId -> insert into Google Tasks
        if (!String(row.title || '').trim()) continue;
        const insertBody = buildGoogleTaskPayload_(row);
        if (insertBody.due === null) delete insertBody.due;
        if (insertBody.completed === null) delete insertBody.completed;

        const created = Tasks.Tasks.insert(insertBody, taskListId);
        if (created && created.id) {
          row.googleTaskId = String(created.id);
          localByGoogleId.set(row.googleTaskId, row);
          remoteById.set(row.googleTaskId, created);
          markChanged(row);
          sheetDirty = true;
          stats.pushed++;
          stats.insertedRemote++;
        }
      } else if (row.deleted && gId) {
        // Deleted local task with googleTaskId -> remove from Google Tasks (ignore 404/already-deleted)
        const remote = remoteById.get(gId);
        if (remote && !remote.deleted) {
          const localMs = parseTimestampMs_(row.updatedAt);
          const remoteMs = parseTimestampMs_(remote.updated);
          if (localMs >= remoteMs) {
            try {
              Tasks.Tasks.remove(taskListId, gId);
              remote.deleted = true;
              stats.removedRemote++;
              stats.pushed++;
            } catch (rmErr) {
              if (!isNotFoundTasksError_(rmErr)) throw rmErr;
            }
          }
        }
      } else if (!row.deleted && gId) {
        // Existing linked task -> patch if local updatedAt is strictly newer than remote
        const remote = remoteById.get(gId);
        if (remote && !remote.deleted) {
          const localMs = parseTimestampMs_(row.updatedAt);
          const remoteMs = parseTimestampMs_(remote.updated);
          if (localMs > remoteMs + 1000) {
            const patchBody = buildGoogleTaskPayload_(row);
            const patched = Tasks.Tasks.patch(patchBody, taskListId, gId);
            if (patched && patched.id) {
              remoteById.set(gId, patched);
              stats.patchedRemote++;
              stats.pushed++;
            }
          }
        }
      }
    } catch (pushErr) {
      if (isTasksApiDisabledError_(pushErr)) {
        return {
          ok: false,
          error: 'Google Tasks API is not enabled. In Apps Script, open Services (+), add "Tasks API", and redeploy the Web App.',
          code: 'TASKS_API_DISABLED',
        };
      }
      stats.errors.push('Push [' + (row.title || row.id) + ']: ' + ((pushErr && pushErr.message) || String(pushErr)));
    }
  }

  // STEP 2: PULL (Google Tasks -> App)
  for (let i = 0; i < remoteItems.length; i++) {
    const item = remoteItems[i];
    const gId = String(item.id || '').trim();
    if (!gId) continue;

    const remoteUpdatedIso = item.updated && !isNaN(Date.parse(item.updated))
      ? new Date(item.updated).toISOString()
      : nowIso;
    const remoteMs = parseTimestampMs_(remoteUpdatedIso);
    const local = localByGoogleId.get(gId);

    if (item.deleted === true) {
      // Remote tombstone -> soft-delete matching local task if remote is newer
      if (local && !local.deleted) {
        const localMs = parseTimestampMs_(local.updatedAt);
        if (remoteMs > localMs) {
          local.deleted = true;
          local.updatedAt = remoteUpdatedIso;
          markChanged(local);
          sheetDirty = true;
          stats.deleted++;
        }
      }
      continue;
    }

    const remoteTitle = String(item.title || '').trim();
    const remoteDue = rfc3339ToDateStr_(item.due);
    const remoteCompleted = item.status === 'completed';
    const remoteCompletedAt = remoteCompleted
      ? (item.completed && !isNaN(Date.parse(item.completed)) ? new Date(item.completed).toISOString() : remoteUpdatedIso)
      : '';

    if (local) {
      // Existing local match -> update if remote is newer
      const localMs = parseTimestampMs_(local.updatedAt);
      if (remoteMs > localMs + 1000) {
        const nextTitle = remoteTitle || local.title || 'Untitled Task';
        const changed =
          local.title !== nextTitle ||
          local.dueDate !== remoteDue ||
          Boolean(local.completed) !== remoteCompleted ||
          local.deleted === true;

        if (changed) {
          local.title = nextTitle;
          local.dueDate = remoteDue;
          local.completed = remoteCompleted;
          local.completedAt = remoteCompletedAt;
          local.deleted = false;
          local.updatedAt = remoteUpdatedIso;
          markChanged(local);
          sheetDirty = true;
          stats.pulled++;
        }
      }
    } else if (remoteTitle) {
      // Remote task with no local match -> insert new row into Tasks sheet
      const baseId = sanitizeGoogleTaskLocalId_(gId);
      const idTaken = rows.some((r) => r.id === baseId);
      const newRow = normalizeIncomingRecord_({
        id: idTaken ? (baseId + '_' + Utilities.getUuid().slice(0, 6)) : baseId,
        title: remoteTitle,
        dueDate: remoteDue,
        startTime: '',
        endTime: '',
        priority: 'medium',
        recurrence: 'none',
        subtasksJson: '[]',
        mandalaGoalId: '',
        completed: remoteCompleted,
        completedAt: remoteCompletedAt,
        updatedAt: remoteUpdatedIso,
        deleted: false,
        googleTaskId: gId,
      }, SCHEMA.Tasks);

      rows.push(newRow);
      localByGoogleId.set(gId, newRow);
      markChanged(newRow);
      sheetDirty = true;
      stats.pulled++;
    }
  }

  if (sheetDirty) {
    writeTableBatch_(ensureSheetSchema_(ss, 'Tasks', SCHEMA.Tasks), SCHEMA.Tasks, rows);
  }

  const changedRows = rows.filter((r) => changedIds.has(r.id));
  return {
    ok: true,
    tasks: changedRows,
    stats,
    taskListId,
    serverTime: nowIso,
  };
}

// ============================================================================
// 8. AI BRAIN DUMP (GEMINI 2.5 FLASH — ENGLISH & ARABIC/IRAQI DIALECT)
// ============================================================================

/**
 * Splits a freeform brain dump into structured Life OS items using Gemini.
 * Expects `{ text, today?, timezone?, pillars? }`.
 * Requires `GEMINI_API_KEY` stored in Apps Script Script Properties.
 */
function handleBrainDump_(payload) {
  const text = String((payload && payload.text) || '').trim();
  if (!text) {
    return { ok: false, error: 'Brain dump text is required.', code: 'BAD_REQUEST' };
  }
  if (text.length > 6000) {
    return { ok: false, error: 'Brain dump is too long (max 6,000 characters).', code: 'PAYLOAD_TOO_LARGE' };
  }

  const apiKey = (PropertiesService.getScriptProperties().getProperty(PROP_KEYS.GEMINI_KEY) || '').trim();
  if (!apiKey) {
    return {
      ok: false,
      error: 'GEMINI_API_KEY is not configured in Apps Script Script Properties.',
      code: 'CONFIG_ERROR',
    };
  }

  const tz = String((payload && payload.timezone) || getCalendarTimeZone_() || 'Asia/Baghdad').trim() || 'Asia/Baghdad';
  const rawToday = String((payload && payload.today) || '').trim();
  const today = /^\d{4}-\d{2}-\d{2}$/.test(rawToday)
    ? rawToday
    : Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');

  let weekdayName = '';
  try {
    const parsedToday = Utilities.parseDate(today + ' 12:00', tz, 'yyyy-MM-dd HH:mm');
    weekdayName = Utilities.formatDate(parsedToday, tz, 'EEEE');
  } catch (e) {
    weekdayName = '';
  }

  const rawPillars = Array.isArray(payload && payload.pillars) ? payload.pillars : [];
  const pillarLines = rawPillars
    .map((p) => (p && typeof p === 'object' ? `${p.index}: ${String(p.title || '').trim()}` : ''))
    .filter(Boolean)
    .join(', ');

  const systemInstruction = [
    'You are the AI Brain Dump sorter for 2027 Life OS.',
    'The user writes or dictates freeform notes in English, Arabic, or Iraqi Arabic dialect (or mixed).',
    'Split the input into atomic, actionable items and classify each item into exactly one type:',
    '"habit", "task", "event", "book", or "journal".',
    '',
    'Classification rules:',
    '- "habit": Recurring routines or daily/weekly schedules (e.g., "Go to pharmacy at 3pm every day", "اروح للصيدلية يومية الساعة 3").',
    '  Fields: title, scheduleDays (array of ints 0=Sun..6=Sat, default [0,1,2,3,4,5,6]), habitType ("boolean" or "numeric"), targetValue (number, default 1), unit (string), pillarIndex (int 0..7 or null).',
    '- "task": One-off to-dos, errands, or reminders with optional date/time (e.g., "Buy 2 chocolate Sunday 9am", "اشتري 2 كاكو الاحد الصبح").',
    '  Fields: title, dueDate ("YYYY-MM-DD" or ""), startTime ("HH:mm" 24h or ""), endTime ("HH:mm" or ""), priority ("low"|"medium"|"high"), pillarIndex (int 0..7 or null).',
    '- "event": Fixed appointments, meetings, classes, shifts, or workshops with a date/time.',
    '  Fields: title, date ("YYYY-MM-DD" or today), startTime ("HH:mm" or ""), endTime ("HH:mm" or ""), notes (string).',
    '- "book": Books to read, currently reading, or finished.',
    '  Fields: title, author (string), totalPages (number or 0), status ("to_read"|"reading"|"finished"), pillarIndex (int 0..7 or null).',
    '- "journal": Feelings, reflections, gratitude, wins, vents, or Minimum Viable Day notes.',
    '  Fields: title (short summary), content (clean text preserving original language/meaning), field ("wins"|"gratitude"|"reflection"|"notes"), mood (int 1..5 or null), energy (int 1..5 or null), tags (array of short lowercase slugs without #).',
    '',
    'Date & language rules:',
    `- Reference today: ${today}${weekdayName ? ' (' + weekdayName + ')' : ''}, timezone: ${tz}.`,
    '- Resolve relative dates/days like "today", "tomorrow", "Sunday 9am", "باجر", "الأحد", "عقب باجر" relative to today.',
    '- Keep item titles natural in the user\'s original language (English stays English, Arabic stays concise Arabic).',
    pillarLines ? `- Optional Mandala pillars (pillarIndex): ${pillarLines}` : '- Use null for pillarIndex if unsure.',
    '',
    'Return ONLY strict JSON matching: { "items": [ ... ] } with no markdown fences and no extra commentary.',
  ].join('\n');

  const reqBody = {
    systemInstruction: {
      parts: [{ text: systemInstruction }],
    },
    contents: [
      {
        role: 'user',
        parts: [{ text }],
      },
    ],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.2,
    },
  };

  const url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key='
    + encodeURIComponent(apiKey);

  const response = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    payload: JSON.stringify(reqBody),
  });

  const code = response.getResponseCode();
  const bodyText = response.getContentText() || '';

  if (code < 200 || code >= 300) {
    let errMsg = `Gemini API error (HTTP ${code})`;
    try {
      const parsedErr = JSON.parse(bodyText);
      if (parsedErr && parsedErr.error && parsedErr.error.message) {
        errMsg = String(parsedErr.error.message);
      }
    } catch (e) {
      // Keep generic HTTP error
    }
    return { ok: false, error: errMsg, code: 'AI_ERROR' };
  }

  let parsedEnvelope;
  try {
    parsedEnvelope = JSON.parse(bodyText);
  } catch (e) {
    return { ok: false, error: 'Failed to parse Gemini API response.', code: 'AI_PARSE_ERROR' };
  }

  const candidateText = parsedEnvelope
    && parsedEnvelope.candidates
    && parsedEnvelope.candidates[0]
    && parsedEnvelope.candidates[0].content
    && parsedEnvelope.candidates[0].content.parts
    && parsedEnvelope.candidates[0].content.parts[0]
    && parsedEnvelope.candidates[0].content.parts[0].text;

  if (!candidateText) {
    return { ok: false, error: 'Gemini returned an empty response. Try rephrasing.', code: 'AI_EMPTY' };
  }

  const cleanedJson = String(candidateText)
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsedOutput;
  try {
    parsedOutput = JSON.parse(cleanedJson);
  } catch (e) {
    return { ok: false, error: 'Gemini returned invalid JSON. Please try again.', code: 'AI_PARSE_ERROR' };
  }

  const rawItems = Array.isArray(parsedOutput)
    ? parsedOutput
    : (parsedOutput && Array.isArray(parsedOutput.items) ? parsedOutput.items : []);

  const items = rawItems
    .slice(0, 40)
    .map((item, idx) => sanitizeBrainDumpItem_(item, idx, today))
    .filter(Boolean);

  return {
    ok: true,
    items,
    serverTime: new Date().toISOString(),
  };
}

function sanitizeBrainDumpItem_(raw, idx, fallbackToday) {
  if (!raw || typeof raw !== 'object') return null;

  const allowedTypes = ['habit', 'task', 'event', 'book', 'journal'];
  const rawType = String(raw.type || '').trim().toLowerCase();
  const type = allowedTypes.indexOf(rawType) !== -1 ? rawType : 'task';

  const title = String(raw.title || raw.content || '').trim().slice(0, 200);
  if (!title) return null;

  const cleanDate = (v, fb = '') => {
    const s = String(v || '').trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : fb;
  };
  const cleanTime = (v) => {
    const s = String(v || '').trim();
    return /^\d{2}:\d{2}$/.test(s) ? s : '';
  };
  const cleanPillar = (v) => {
    if (v === '' || v === null || v === undefined) return '';
    const n = Number(v);
    return !isNaN(n) && n >= 0 && n <= 7 ? Math.floor(n) : '';
  };
  const cleanRating = (v) => {
    if (v === '' || v === null || v === undefined) return '';
    const n = Math.round(Number(v));
    return !isNaN(n) && n >= 1 && n <= 5 ? n : '';
  };

  const tempId = 'bd_' + idx + '_' + Utilities.getUuid().slice(0, 8);

  if (type === 'habit') {
    const rawDays = Array.isArray(raw.scheduleDays) ? raw.scheduleDays : [];
    const days = rawDays
      .map((d) => Number(d))
      .filter((d) => !isNaN(d) && d >= 0 && d <= 6)
      .map((d) => Math.floor(d));
    const uniqueDays = [];
    days.forEach((d) => { if (uniqueDays.indexOf(d) === -1) uniqueDays.push(d); });

    const habitType = String(raw.habitType || 'boolean').toLowerCase() === 'numeric' ? 'numeric' : 'boolean';
    const targetNum = Number(raw.targetValue);
    const targetValue = habitType === 'numeric' && !isNaN(targetNum) && targetNum > 0 ? targetNum : 1;

    return {
      tempId,
      type: 'habit',
      title,
      habitType,
      targetValue,
      unit: habitType === 'numeric' ? String(raw.unit || '').trim().slice(0, 30) : '',
      scheduleDays: uniqueDays.length > 0 ? uniqueDays : [0, 1, 2, 3, 4, 5, 6],
      pillarIndex: cleanPillar(raw.pillarIndex),
    };
  }

  if (type === 'event') {
    return {
      tempId,
      type: 'event',
      title,
      date: cleanDate(raw.date, fallbackToday),
      startTime: cleanTime(raw.startTime),
      endTime: cleanTime(raw.endTime),
      notes: String(raw.notes || '').trim().slice(0, 500),
    };
  }

  if (type === 'book') {
    const allowedStatuses = ['to_read', 'reading', 'finished'];
    const rawStatus = String(raw.status || 'to_read').trim().toLowerCase();
    const status = allowedStatuses.indexOf(rawStatus) !== -1 ? rawStatus : 'to_read';
    const pages = Number(raw.totalPages);
    return {
      tempId,
      type: 'book',
      title,
      author: String(raw.author || '').trim().slice(0, 120),
      totalPages: !isNaN(pages) && pages > 0 ? Math.round(pages) : 0,
      status,
      pillarIndex: cleanPillar(raw.pillarIndex),
    };
  }

  if (type === 'journal') {
    const allowedFields = ['wins', 'gratitude', 'reflection', 'notes'];
    const rawField = String(raw.field || 'notes').trim().toLowerCase();
    const field = allowedFields.indexOf(rawField) !== -1 ? rawField : 'notes';
    const rawTags = Array.isArray(raw.tags) ? raw.tags : [];
    const tags = rawTags
      .map((t) => String(t || '').trim().toLowerCase().replace(/^#/, '').replace(/[^a-z0-9\u0600-\u06FF_-]/g, '').slice(0, 32))
      .filter(Boolean)
      .slice(0, 8);
    return {
      tempId,
      type: 'journal',
      title,
      content: String(raw.content || raw.title || '').trim().slice(0, 2000),
      field,
      mood: cleanRating(raw.mood),
      energy: cleanRating(raw.energy),
      tags,
    };
  }

  // Default: task
  const allowedPriorities = ['low', 'medium', 'high'];
  const rawPriority = String(raw.priority || 'medium').trim().toLowerCase();
  const priority = allowedPriorities.indexOf(rawPriority) !== -1 ? rawPriority : 'medium';

  return {
    tempId,
    type: 'task',
    title,
    dueDate: cleanDate(raw.dueDate, ''),
    startTime: cleanTime(raw.startTime),
    endTime: cleanTime(raw.endTime),
    priority,
    pillarIndex: cleanPillar(raw.pillarIndex),
  };
}

// ============================================================================
// AI ENERGY & FOCUS TRIAGE + TASK SIMPLIFIER (Interactions API, non-locking)
// ============================================================================

/**
 * Extracts text content from a Gemini Interactions API response envelope.
 * Supports the current `steps` schema (`model_output` -> `content[]`) plus
 * legacy `outputs[]`, SDK `output_text`, and `candidates[]` fallbacks.
 */
function extractInteractionText_(envelope) {
  if (!envelope || typeof envelope !== 'object') return '';

  // Primary: May/June 2026 Interactions API `steps` schema
  if (Array.isArray(envelope.steps)) {
    const chunks = [];
    for (let i = 0; i < envelope.steps.length; i++) {
      const step = envelope.steps[i];
      if (!step || step.type !== 'model_output') continue;
      if (Array.isArray(step.content)) {
        for (let j = 0; j < step.content.length; j++) {
          const part = step.content[j];
          if (part && part.type === 'text' && typeof part.text === 'string' && part.text.trim()) {
            chunks.push(part.text);
          } else if (typeof part === 'string' && part.trim()) {
            chunks.push(part);
          }
        }
      } else if (typeof step.text === 'string' && step.text.trim()) {
        chunks.push(step.text);
      }
    }
    if (chunks.length > 0) return chunks.join('\n').trim();
  }

  // Convenience top-level field
  if (typeof envelope.output_text === 'string' && envelope.output_text.trim()) {
    return envelope.output_text.trim();
  }

  // Legacy Interactions API `outputs` fallback
  if (Array.isArray(envelope.outputs)) {
    const chunks = [];
    for (let i = 0; i < envelope.outputs.length; i++) {
      const out = envelope.outputs[i];
      if (out && out.type === 'text' && typeof out.text === 'string' && out.text.trim()) {
        chunks.push(out.text);
      }
    }
    if (chunks.length > 0) return chunks.join('\n').trim();
  }

  // Legacy generateContent `candidates` fallback
  const candidateText = envelope.candidates
    && envelope.candidates[0]
    && envelope.candidates[0].content
    && envelope.candidates[0].content.parts
    && envelope.candidates[0].content.parts[0]
    && envelope.candidates[0].content.parts[0].text;
  if (typeof candidateText === 'string' && candidateText.trim()) {
    return candidateText.trim();
  }

  return '';
}

/**
 * Triages today's open tasks against the user's current Energy (0-100%) and
 * Focus (0-100%) levels using `gemini-3.5-flash-lite` via `/v1beta/interactions`.
 * Runs without ScriptLock so concurrent sheet syncs are never blocked.
 *
 * Expects: `{ energyPct, focusPct, today, timezone, tasks: [{ id, title, priority, dueDate, startTime, subtasksCount }] }`
 * Returns: `{ ok: true, recommendedIds, deferredIds, simplifications: [{ taskId, microTitle, steps }], source: 'ai', serverTime }`
 */
function handleTriageTasks_(payload) {
  const clampPct = (v, fb) => {
    const n = Number(v);
    if (isNaN(n)) return fb;
    return Math.max(0, Math.min(100, Math.round(n)));
  };

  const energyPct = clampPct(payload && payload.energyPct, 70);
  const focusPct = clampPct(payload && payload.focusPct, 70);
  const tz = String((payload && payload.timezone) || getCalendarTimeZone_() || 'Asia/Baghdad').trim() || 'Asia/Baghdad';
  const rawToday = String((payload && payload.today) || '').trim();
  const today = /^\d{4}-\d{2}-\d{2}$/.test(rawToday)
    ? rawToday
    : Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');

  const rawTasks = Array.isArray(payload && payload.tasks) ? payload.tasks : [];
  const tasks = rawTasks
    .slice(0, 40)
    .map((t) => {
      if (!t || typeof t !== 'object') return null;
      const id = String(t.id || '').trim();
      const title = String(t.title || '').trim().slice(0, 200);
      if (!id || !title) return null;
      const pr = String(t.priority || 'medium').trim().toLowerCase();
      return {
        id,
        title,
        priority: (pr === 'high' || pr === 'low') ? pr : 'medium',
        dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(t.dueDate || '')) ? String(t.dueDate) : '',
        startTime: /^\d{2}:\d{2}$/.test(String(t.startTime || '')) ? String(t.startTime) : '',
        subtasksCount: Math.max(0, Math.min(50, Number(t.subtasksCount) || 0)),
      };
    })
    .filter(Boolean);

  if (tasks.length === 0) {
    return {
      ok: true,
      recommendedIds: [],
      deferredIds: [],
      simplifications: [],
      source: 'ai',
      serverTime: new Date().toISOString(),
    };
  }

  const apiKey = (PropertiesService.getScriptProperties().getProperty(PROP_KEYS.GEMINI_KEY) || '').trim();
  if (!apiKey) {
    return {
      ok: false,
      error: 'GEMINI_API_KEY is not configured in Apps Script Script Properties.',
      code: 'CONFIG_ERROR',
    };
  }

  const systemInstruction = [
    'You are a calm, practical task triage & simplification coach inside 2027 Life OS.',
    'You receive the user\'s current Energy % (0-100) and Focus % (0-100), today\'s date, and their open tasks.',
    'Tasks may be in English, Arabic, Iraqi Arabic dialect, or mixed.',
    '',
    'Rules:',
    '1. Sort EVERY provided task ID into either "recommendedIds" (fit for current energy & focus) or "deferredIds" (better saved for higher energy/focus). Do not invent or omit IDs.',
    '2. When Energy or Focus is low (< 45%), keep short, urgent, overdue, or low-friction tasks in "recommendedIds", and defer non-urgent heavy/deep-work tasks to "deferredIds".',
    '3. Keep "recommendedIds" ordered from best immediate next step to heaviest.',
    '4. For any heavy, intimidating, or multi-step task (especially when Energy or Focus < 55%, or subtasksCount == 0 on a big task), include an entry in "simplifications":',
    '   - "taskId": exact input task id',
    '   - "microTitle": concise encouraging preview label (NEVER modify the real task title in the app)',
    '   - "steps": 3 to 4 ultra-clear micro-steps, where step 1 is ALWAYS a tiny 5-minute starter action to overcome inertia.',
    '5. Match the user\'s language per task: English tasks get concise English steps; Arabic/Iraqi tasks get natural, concise Arabic steps.',
    '6. Return strictly valid JSON matching the requested schema.',
  ].join('\n');

  const userInput = JSON.stringify({
    today,
    timezone: tz,
    energyPct,
    focusPct,
    tasks,
  });

  const responseSchema = {
    type: 'object',
    properties: {
      recommendedIds: {
        type: 'array',
        items: { type: 'string' },
      },
      deferredIds: {
        type: 'array',
        items: { type: 'string' },
      },
      simplifications: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            taskId: { type: 'string' },
            microTitle: { type: 'string' },
            steps: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['taskId', 'microTitle', 'steps'],
        },
      },
    },
    required: ['recommendedIds', 'deferredIds', 'simplifications'],
  };

  // Gemini 3.5 Flash-Lite via Interactions API (do NOT pass deprecated temperature/top_p/top_k)
  const reqBody = {
    model: 'gemini-3.5-flash-lite',
    system_instruction: systemInstruction,
    input: userInput,
    store: false,
    generation_config: {
      thinking_level: 'minimal',
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: responseSchema,
    },
  };

  const response = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'x-goog-api-key': apiKey,
    },
    muteHttpExceptions: true,
    payload: JSON.stringify(reqBody),
  });

  const code = response.getResponseCode();
  const bodyText = response.getContentText() || '';

  if (code < 200 || code >= 300) {
    let errMsg = `Gemini Interactions API error (HTTP ${code})`;
    try {
      const parsedErr = JSON.parse(bodyText);
      if (parsedErr && parsedErr.error && parsedErr.error.message) {
        errMsg = String(parsedErr.error.message);
      }
    } catch (e) {
      // Keep HTTP error
    }
    return { ok: false, error: errMsg, code: 'AI_ERROR' };
  }

  let envelope;
  try {
    envelope = JSON.parse(bodyText);
  } catch (e) {
    return { ok: false, error: 'Failed to parse Gemini Interactions response.', code: 'AI_PARSE_ERROR' };
  }

  const outputText = extractInteractionText_(envelope);
  if (!outputText) {
    return { ok: false, error: 'Gemini returned an empty triage response.', code: 'AI_EMPTY' };
  }

  const cleanedJson = String(outputText)
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed;
  try {
    parsed = JSON.parse(cleanedJson);
  } catch (e) {
    return { ok: false, error: 'Gemini returned invalid JSON for task triage.', code: 'AI_PARSE_ERROR' };
  }

  const clean = sanitizeTriageResult_(parsed, tasks);
  return {
    ok: true,
    recommendedIds: clean.recommendedIds,
    deferredIds: clean.deferredIds,
    simplifications: clean.simplifications,
    source: 'ai',
    serverTime: new Date().toISOString(),
  };
}

function sanitizeTriageResult_(raw, inputTasks) {
  const validIds = {};
  inputTasks.forEach((t) => { validIds[t.id] = true; });

  const seen = {};
  const recommendedIds = [];
  const deferredIds = [];

  (Array.isArray(raw && raw.recommendedIds) ? raw.recommendedIds : []).forEach((id) => {
    const clean = String(id || '').trim();
    if (clean && validIds[clean] && !seen[clean]) {
      seen[clean] = true;
      recommendedIds.push(clean);
    }
  });

  (Array.isArray(raw && raw.deferredIds) ? raw.deferredIds : []).forEach((id) => {
    const clean = String(id || '').trim();
    if (clean && validIds[clean] && !seen[clean]) {
      seen[clean] = true;
      deferredIds.push(clean);
    }
  });

  // Never drop a task if the model omitted an ID
  inputTasks.forEach((t) => {
    if (!seen[t.id]) recommendedIds.push(t.id);
  });

  const simSeen = {};
  const simplifications = [];
  (Array.isArray(raw && raw.simplifications) ? raw.simplifications : []).forEach((s) => {
    if (!s || typeof s !== 'object') return;
    const taskId = String(s.taskId || '').trim();
    if (!taskId || !validIds[taskId] || simSeen[taskId]) return;
    const microTitle = String(s.microTitle || '').trim().slice(0, 120);
    const steps = (Array.isArray(s.steps) ? s.steps : [])
      .map((st) => String(st || '').trim().slice(0, 140))
      .filter(Boolean)
      .slice(0, 6);
    if (steps.length === 0) return;
    simSeen[taskId] = true;
    simplifications.push({
      taskId,
      microTitle: microTitle || '5-min starter plan',
      steps,
    });
  });

  return { recommendedIds, deferredIds, simplifications };
}

