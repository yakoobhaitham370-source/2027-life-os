/**
 * ============================================================================
 * 2027 Life OS — Core Application (Phase 2)
 * Modular vanilla JS: offline-first state store, LWW sync engine, Settings,
 * Today Command Center, Tasks, Habits, and view hooks for Phases 3 & 4.
 * ============================================================================
 */
(() => {
  'use strict';

  // --------------------------------------------------------------------------
  // CONSTANTS & KEYS
  // --------------------------------------------------------------------------
  const STORAGE_KEYS = {
    STATE: 'lifeos_2027_state',
    CONFIG: 'lifeos_2027_config',
    THEME: 'lifeos_2027_theme',
    SIDEBAR: 'lifeos_2027_sidebar',
  };

  const TABLES = [
    'Mandala',
    'Tasks',
    'Habits',
    'HabitLogs',
    'CalendarEvents',
    'JournalMeta',
    'VisionBoard',
    'Books',
  ];

  const TABLE_PK = {
    Mandala: 'cellId',
    Tasks: 'id',
    Habits: 'id',
    HabitLogs: 'id',
    CalendarEvents: 'id',
    JournalMeta: 'id',
    VisionBoard: 'id',
    Books: 'id',
  };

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

  const HABIT_COLORS = DEFAULT_PILLARS.map((p) => p.color).concat(['#0f766e', '#0369a1', '#b91c1c']);
  const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0]; // Mon..Sun
  const VIEW_TITLES = {
    today: 'Today',
    tasks: 'Tasks',
    habits: 'Habits',
    mandala: 'Mandala',
    calendar: 'Calendar',
    journal: 'Journal',
    vision: 'Vision Board',
    books: '52 Books',
    review: 'Review',
  };

  const UI_ICONS = {
    flame: '<svg class="ui-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>',
    repeat: '<svg class="ui-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>',
    camera: '<svg class="ui-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>',
    check: '<svg class="ui-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
    edit: '<svg class="ui-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>',
    starFilled: '<svg class="ui-icon" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
    starOutline: '<svg class="ui-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
  };

  const MOODS = [
    { value: 1, label: 'Rough', icon: '<svg class="ui-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M16 16s-1.5-2-4-2-4 2-4 2"/><path d="m8 9 2 1-2 1"/><path d="m16 9-2 1 2 1"/></svg>' },
    { value: 2, label: 'Low', icon: '<svg class="ui-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M16 16s-1.5-2-4-2-4 2-4 2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>' },
    { value: 3, label: 'Okay', icon: '<svg class="ui-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="8" y1="15" x2="16" y2="15"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>' },
    { value: 4, label: 'Good', icon: '<svg class="ui-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>' },
    { value: 5, label: 'Great', icon: '<svg class="ui-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 3 4 3 4-3 4-3"/><path d="M8 9.5s.5-1 1.5-1 1.5 1 1.5 1"/><path d="M13 9.5s.5-1 1.5-1 1.5 1 1.5 1"/></svg>' },
  ];

  const ENERGIES = [
    { value: 1, label: 'Drained', icon: '<svg class="ui-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="16" height="10" x="2" y="7" rx="2"/><line x1="22" y1="11" x2="22" y2="13"/></svg>' },
    { value: 2, label: 'Tired', icon: '<svg class="ui-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="16" height="10" x="2" y="7" rx="2"/><line x1="22" y1="11" x2="22" y2="13"/><line x1="6" y1="11" x2="6" y2="13"/></svg>' },
    { value: 3, label: 'Steady', icon: '<svg class="ui-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="16" height="10" x="2" y="7" rx="2"/><line x1="22" y1="11" x2="22" y2="13"/><line x1="6" y1="11" x2="6" y2="13"/><line x1="10" y1="11" x2="10" y2="13"/></svg>' },
    { value: 4, label: 'Strong', icon: '<svg class="ui-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="16" height="10" x="2" y="7" rx="2"/><line x1="22" y1="11" x2="22" y2="13"/><line x1="6" y1="11" x2="6" y2="13"/><line x1="10" y1="11" x2="10" y2="13"/><line x1="14" y1="11" x2="14" y2="13"/></svg>' },
    { value: 5, label: 'Peak', icon: '<svg class="ui-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>' },
  ];

  const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };

  // --------------------------------------------------------------------------
  // UTILITIES (XSS-safe escaping, dates, IDs)
  // --------------------------------------------------------------------------
  function escapeHtml(val) {
    return String(val === null || val === undefined ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeColor(color, fallback = '#0f766e') {
    const s = String(color || '').trim();
    return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : fallback;
  }

  function uid(prefix = 'id') {
    const rand = (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
    return `${prefix}_${rand}`;
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function parseMs(iso) {
    if (!iso) return 0;
    const ms = Date.parse(String(iso));
    return Number.isNaN(ms) ? 0 : ms;
  }

  function toDateStr(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function parseLocalDate(dateStr) {
    if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return new Date();
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d, 12, 0, 0);
  }

  function addDays(dateStr, days) {
    const d = parseLocalDate(dateStr);
    d.setDate(d.getDate() + days);
    return toDateStr(d);
  }

  function addMonths(dateStr, months) {
    const d = parseLocalDate(dateStr);
    const targetDay = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + months);
    const maxDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(targetDay, maxDay));
    return toDateStr(d);
  }

  function formatFriendlyDate(dateStr) {
    if (!dateStr) return '';
    const today = toDateStr();
    if (dateStr === today) return 'Today';
    if (dateStr === addDays(today, 1)) return 'Tomorrow';
    if (dateStr === addDays(today, -1)) return 'Yesterday';
    const d = parseLocalDate(dateStr);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }

  function formatTime12(hhmm) {
    if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return '';
    const [h, m] = hhmm.split(':').map(Number);
    const suffix = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 || 12;
    return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
  }

  function safeJsonArray(val, fallback = []) {
    if (Array.isArray(val)) return val;
    if (!val) return fallback;
    try {
      const parsed = JSON.parse(String(val));
      return Array.isArray(parsed) ? parsed : fallback;
    } catch {
      return fallback;
    }
  }

  function formatRelativeTime(iso) {
    if (!iso) return 'Never';
    const diffSec = Math.round((Date.now() - parseMs(iso)) / 1000);
    if (diffSec < 10) return 'Just now';
    if (diffSec < 60) return `${diffSec}s ago`;
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  }

  function get2027Progress() {
    const now = new Date();
    const start = new Date(2027, 0, 1, 0, 0, 0);
    const end = new Date(2028, 0, 1, 0, 0, 0);
    if (now < start) {
      const daysUntil = Math.ceil((start - now) / 86400000);
      return { phase: 'before', dayOfYear: 0, totalDays: 365, pct: 0, daysUntil };
    }
    if (now >= end) {
      return { phase: 'after', dayOfYear: 365, totalDays: 365, pct: 100, daysUntil: 0 };
    }
    const elapsedMs = now - start;
    const totalMs = end - start;
    const dayOfYear = Math.floor(elapsedMs / 86400000) + 1;
    const pct = Math.min(100, Math.max(0, (elapsedMs / totalMs) * 100));
    return { phase: 'during', dayOfYear, totalDays: 365, pct, daysLeft: 365 - dayOfYear };
  }

  function getGreeting() {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 18) return 'Good afternoon';
    return 'Good evening';
  }

  // --------------------------------------------------------------------------
  // DEFAULT MANDALA SEED (73 canonical rows, matches Code.gs verbatim)
  // --------------------------------------------------------------------------
  function buildDefaultMandala() {
    const epoch = '1970-01-01T00:00:00.000Z';
    const rows = [
      {
        cellId: 'center',
        pillarIndex: -1,
        goalIndex: -1,
        type: 'center',
        title: '2027: My Best Year Yet',
        icon: 'compass',
        color: '#0f766e',
        targetValue: '',
        currentValue: '',
        progressPct: 0,
        updatedAt: epoch,
      },
    ];
    DEFAULT_PILLARS.forEach((p, pIdx) => {
      rows.push({
        cellId: `p${pIdx}`,
        pillarIndex: pIdx,
        goalIndex: -1,
        type: 'pillar',
        title: p.title,
        icon: p.icon,
        color: p.color,
        targetValue: '',
        currentValue: '',
        progressPct: 0,
        updatedAt: epoch,
      });
      for (let gIdx = 0; gIdx < 8; gIdx++) {
        rows.push({
          cellId: `p${pIdx}_g${gIdx}`,
          pillarIndex: pIdx,
          goalIndex: gIdx,
          type: 'goal',
          title: '',
          icon: '',
          color: p.color,
          targetValue: '',
          currentValue: '',
          progressPct: 0,
          updatedAt: epoch,
        });
      }
    });
    return rows;
  }

  function createEmptyState() {
    return {
      Mandala: buildDefaultMandala(),
      Tasks: [],
      Habits: [],
      HabitLogs: [],
      CalendarEvents: [],
      JournalMeta: [],
      VisionBoard: [],
      Books: [],
      _meta: {
        lastSyncedAt: null,
        dirty: {}, // { tableName: [id1, id2, ...] }
        calendarTimeZone: null,
        energyCheckins: {}, // { [YYYY-MM-DD (Asia/Baghdad)]: { energyPct, focusPct, triage, updatedAt } }
      },
    };
  }

  // --------------------------------------------------------------------------
  // CONFIG & STATE STORE (localStorage offline-first)
  // --------------------------------------------------------------------------
  let config = loadConfig();
  let state = loadState();
  const listeners = new Set();

  function loadConfig() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.CONFIG);
      const parsed = raw ? JSON.parse(raw) : {};
      return {
        apiUrl: String(parsed.apiUrl || '').trim(),
        secretKey: String(parsed.secretKey || ''),
      };
    } catch {
      return { apiUrl: '', secretKey: '' };
    }
  }

  function saveConfig(next) {
    config = {
      apiUrl: String(next.apiUrl || '').trim(),
      secretKey: String(next.secretKey || ''),
    };
    localStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(config));
  }

  function isConfigured() {
    return Boolean(config.apiUrl && config.secretKey);
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.STATE);
      if (!raw) return createEmptyState();
      const parsed = JSON.parse(raw);
      const base = createEmptyState();
      TABLES.forEach((t) => {
        if (Array.isArray(parsed[t]) && (t !== 'Mandala' || parsed[t].length > 0)) {
          base[t] = parsed[t];
        }
      });
      if (parsed._meta && typeof parsed._meta === 'object') {
        base._meta = {
          lastSyncedAt: parsed._meta.lastSyncedAt || null,
          dirty: parsed._meta.dirty && typeof parsed._meta.dirty === 'object' ? parsed._meta.dirty : {},
          calendarTimeZone: parsed._meta.calendarTimeZone || null,
          energyCheckins: parsed._meta.energyCheckins && typeof parsed._meta.energyCheckins === 'object'
            ? parsed._meta.energyCheckins
            : {},
        };
      }
      return base;
    } catch {
      return createEmptyState();
    }
  }

  function persistState() {
    try {
      localStorage.setItem(STORAGE_KEYS.STATE, JSON.stringify(state));
    } catch (err) {
      console.error('Failed to persist state:', err);
      toast('Local storage is full. Consider exporting a backup.', 'error');
    }
  }

  function emitChange() {
    listeners.forEach((fn) => {
      try { fn(state); } catch (e) { console.error(e); }
    });
    if (isBooted) scheduleWidgetSnapshotExport();
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function getDirtyCount() {
    const dirty = state._meta.dirty || {};
    return TABLES.reduce((sum, t) => sum + (Array.isArray(dirty[t]) ? dirty[t].length : 0), 0);
  }

  function markDirty(table, key) {
    if (!state._meta.dirty) state._meta.dirty = {};
    if (!Array.isArray(state._meta.dirty[table])) state._meta.dirty[table] = [];
    if (!state._meta.dirty[table].includes(key)) {
      state._meta.dirty[table].push(key);
    }
  }

  function clearDirtyEntry(table, key, syncedUpdatedAt) {
    const arr = state._meta.dirty && state._meta.dirty[table];
    if (!Array.isArray(arr)) return;
    const pk = TABLE_PK[table];
    const current = state[table].find((r) => r[pk] === key);
    // Only clear dirty flag if the local record wasn't edited AGAIN while sync was in-flight
    if (!current || parseMs(current.updatedAt) <= parseMs(syncedUpdatedAt)) {
      state._meta.dirty[table] = arr.filter((k) => k !== key);
    }
  }

  function upsertRecord(table, record, options = {}) {
    const pk = TABLE_PK[table];
    if (!pk) throw new Error('Unknown table: ' + table);
    const next = Object.assign({}, record);
    if (!next[pk]) next[pk] = uid(table.slice(0, 3).toLowerCase());
    if (!options.preserveTimestamp) next.updatedAt = nowIso();
    if (table !== 'Mandala' && table !== 'HabitLogs' && typeof next.deleted !== 'boolean') {
      next.deleted = false;
    }

    const idx = state[table].findIndex((r) => r[pk] === next[pk]);
    if (idx === -1) {
      state[table].push(next);
    } else {
      state[table][idx] = Object.assign({}, state[table][idx], next);
    }

    if (!options.skipDirty) {
      markDirty(table, next[pk]);
    }
    persistState();
    emitChange();

    if (!options.skipSync) {
      scheduleBackgroundSync();
    }
    return state[table].find((r) => r[pk] === next[pk]);
  }

  function softDeleteRecord(table, id) {
    const pk = TABLE_PK[table];
    const existing = state[table].find((r) => r[pk] === id);
    if (!existing) return;
    upsertRecord(table, Object.assign({}, existing, { deleted: true }));
  }

  function getActive(table) {
    if (table === 'Mandala' || table === 'HabitLogs') return state[table].slice();
    return state[table].filter((r) => !r.deleted);
  }

  /**
   * Last-Write-Wins merge per record. Never clobbers newer local edits.
   */
  function pruneDeletedTasksFromTriage() {
    const checkins = state._meta && state._meta.energyCheckins;
    if (!checkins || typeof checkins !== 'object') return;
    const deletedIds = new Set();
    (state.Tasks || []).forEach((t) => {
      if (t && t.id && t.deleted) deletedIds.add(t.id);
    });
    if (deletedIds.size === 0) return;
    Object.keys(checkins).forEach((dateKey) => {
      const entry = checkins[dateKey];
      if (!entry || !entry.triage) return;
      if (Array.isArray(entry.triage.recommendedIds)) {
        entry.triage.recommendedIds = entry.triage.recommendedIds.filter((id) => !deletedIds.has(id));
      }
      if (Array.isArray(entry.triage.deferredIds)) {
        entry.triage.deferredIds = entry.triage.deferredIds.filter((id) => !deletedIds.has(id));
      }
    });
  }

  function mergeServerData(serverData) {
    if (!serverData || typeof serverData !== 'object') return;
    let tasksTouched = false;
    TABLES.forEach((table) => {
      const incoming = serverData[table];
      if (!Array.isArray(incoming)) return;
      if (table === 'Tasks') tasksTouched = true;
      const pk = TABLE_PK[table];
      const map = new Map();
      state[table].forEach((rec) => {
        if (rec && rec[pk]) map.set(rec[pk], rec);
      });

      incoming.forEach((srv) => {
        if (!srv || !srv[pk]) return;
        const local = map.get(srv[pk]);
        if (!local) {
          map.set(srv[pk], srv);
        } else {
          const srvMs = parseMs(srv.updatedAt);
          const locMs = parseMs(local.updatedAt);
          if (srvMs > locMs) {
            if (table === 'Tasks' && !srv.googleTaskId && local.googleTaskId) {
              srv = Object.assign({}, srv, { googleTaskId: local.googleTaskId });
            }
            map.set(srv[pk], srv);
          } else if (srvMs === locMs) {
            // Preserve server-assigned IDs (docId / googleEventId / googleTaskId) even on timestamp tie
            if (table === 'JournalMeta' && srv.docId && !local.docId) {
              local.docId = srv.docId;
            }
            if (table === 'CalendarEvents' && srv.googleEventId && !local.googleEventId) {
              local.googleEventId = srv.googleEventId;
            }
            if (table === 'Tasks' && srv.googleTaskId && !local.googleTaskId) {
              local.googleTaskId = srv.googleTaskId;
            }
          }
        }
      });

      state[table] = Array.from(map.values());
    });
    if (tasksTouched) {
      pruneDeletedTasksFromTriage();
    }
  }

  // --------------------------------------------------------------------------
  // SYNC ENGINE (CORS-safe text/plain POST to Apps Script)
  // --------------------------------------------------------------------------
  const syncState = {
    status: 'unconfigured', // unconfigured | synced | syncing | offline | error
    lastError: null,
    inFlight: false,
    debounceTimer: null,
    lastFocusPullMs: 0,
  };

  function setSyncStatus(status, errMsg = null) {
    syncState.status = status;
    syncState.lastError = errMsg;
    updateSyncIndicators();
  }

  function refreshInitialSyncStatus() {
    if (!isConfigured()) {
      setSyncStatus('unconfigured');
    } else if (!navigator.onLine) {
      setSyncStatus('offline');
    } else if (state._meta.lastSyncedAt) {
      setSyncStatus('synced');
    } else {
      setSyncStatus('synced');
    }
  }

  function updateSyncIndicators() {
    const labelMap = {
      unconfigured: 'Setup',
      synced: getDirtyCount() > 0 ? 'Pending' : 'Synced',
      syncing: 'Syncing…',
      offline: 'Offline',
      error: 'Error',
    };
    const label = labelMap[syncState.status] || 'Sync';
    const title = syncState.lastError
      ? `Sync error: ${syncState.lastError}`
      : (state._meta.lastSyncedAt ? `Last synced ${formatRelativeTime(state._meta.lastSyncedAt)}` : 'Click to sync or configure');

    document.querySelectorAll('[data-sync-pill]').forEach((el) => {
      el.setAttribute('data-status', syncState.status);
      el.setAttribute('title', title);
      const txt = el.querySelector('.sync-text-label');
      if (txt) txt.textContent = label;
    });

    document.querySelectorAll('[data-sync-icon]').forEach((icon) => {
      icon.classList.toggle('spinning', syncState.status === 'syncing');
    });

    const lastEl = document.getElementById('settingsLastSynced');
    if (lastEl) lastEl.textContent = formatRelativeTime(state._meta.lastSyncedAt);
    const pendingEl = document.getElementById('settingsPendingCount');
    if (pendingEl) pendingEl.textContent = String(getDirtyCount());
    const settingsSyncBtn = document.getElementById('settingsSyncNowBtn');
    if (settingsSyncBtn) {
      const syncing = syncState.status === 'syncing';
      settingsSyncBtn.disabled = syncing;
      settingsSyncBtn.textContent = syncing ? 'Syncing…' : 'Sync Now';
    }
  }

  async function apiPost(payload) {
    if (!isConfigured()) {
      throw new Error('Configure Apps Script URL and Secret Sync Key in Settings first.');
    }
    const body = Object.assign({}, payload, { secretKey: config.secretKey });
    const res = await fetch(config.apiUrl, {
      method: 'POST',
      // Use text/plain to prevent CORS preflight OPTIONS failure on Netlify -> Apps Script
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      redirect: 'follow',
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`);
    }
    const data = await res.json();
    if (!data || data.ok === false) {
      throw new Error((data && data.error) || 'Backend returned an error.');
    }
    return data;
  }

  function scheduleBackgroundSync() {
    if (!isConfigured()) return;
    if (!navigator.onLine) {
      setSyncStatus('offline');
      return;
    }
    clearTimeout(syncState.debounceTimer);
    syncState.debounceTimer = setTimeout(() => {
      syncNow({ silent: true });
    }, 1800);
  }

  async function syncNow(options = {}) {
    if (!isConfigured()) {
      setSyncStatus('unconfigured');
      if (!options.silent) openSettingsModal();
      return null;
    }
    if (!navigator.onLine) {
      setSyncStatus('offline');
      if (!options.silent) toast('You are offline — changes are saved locally.', 'default');
      return null;
    }
    if (syncState.inFlight) return null;

    syncState.inFlight = true;
    setSyncStatus('syncing');

    // Snapshot dirty records and their timestamps so concurrent local edits stay dirty
    const changes = {};
    const sentSnapshots = [];
    let hasChanges = false;
    TABLES.forEach((table) => {
      const ids = (state._meta.dirty && state._meta.dirty[table]) || [];
      if (ids.length === 0) return;
      const pk = TABLE_PK[table];
      const recs = ids
        .map((id) => state[table].find((r) => r[pk] === id))
        .filter(Boolean)
        .map((r) => Object.assign({}, r));
      if (recs.length > 0) {
        changes[table] = recs;
        hasChanges = true;
        recs.forEach((r) => sentSnapshots.push({ table, key: r[pk], updatedAt: r.updatedAt }));
      }
    });

    try {
      // Upload any offline-captured base64 images to Drive before sending to Sheets
      // (prevents exceeding Google Sheets' 50,000-character cell limit).
      const imageTargets = [
        { table: 'JournalMeta', field: 'photoDriveUrl', prefix: 'journal' },
        { table: 'VisionBoard', field: 'imageUrl', prefix: 'vision' },
        { table: 'Books', field: 'coverUrl', prefix: 'book' },
      ];
      for (const target of imageTargets) {
        const dirtyRecs = changes[target.table];
        if (!Array.isArray(dirtyRecs)) continue;
        const pk = TABLE_PK[target.table];
        for (const rec of dirtyRecs) {
          const rawVal = rec[target.field];
          if (typeof rawVal !== 'string' || !rawVal.startsWith('data:image/')) continue;
          const uploadRes = await apiPost({
            action: 'uploadImage',
            base64: rawVal,
            mimeType: 'image/jpeg',
            fileName: `${target.prefix}_${rec[pk]}.jpg`,
          });
          const uploadedUrl = uploadRes.url || uploadRes.directUrl;
          if (!uploadedUrl) {
            throw new Error(`Image upload for ${target.prefix} ${rec[pk]} returned no URL.`);
          }
          rec[target.field] = uploadedUrl;
          const liveRec = state[target.table].find((r) => r[pk] === rec[pk]);
          if (liveRec) {
            liveRec[target.field] = uploadedUrl;
            persistState();
          }
        }
      }

      const result = hasChanges || options.syncCalendar
        ? await apiPost({
            action: 'sync',
            changes,
            options: {
              syncCalendar: Boolean(options.syncCalendar),
              syncJournalDocs: options.syncJournalDocs !== false,
              startDate: options.startDate,
              endDate: options.endDate,
            },
          })
        : await apiPost({ action: 'pull' });

      if (result.data) {
        mergeServerData(result.data);
      }

      // Clear only the dirty entries that weren't modified again during the request
      sentSnapshots.forEach((snap) => clearDirtyEntry(snap.table, snap.key, snap.updatedAt));

      state._meta.lastSyncedAt = result.serverTime || nowIso();
      if (result.calendarTimeZone) {
        state._meta.calendarTimeZone = result.calendarTimeZone;
      }

      persistState();
      syncState.inFlight = false;
      setSyncStatus('synced');
      emitChange();
      scheduleWidgetSnapshotExport({ immediate: true, force: true });

      if (!options.silent) {
        toast(options.syncCalendar ? 'Workspace & Google Calendar synced' : 'Synced with Google Workspace', 'success');
      }
      if (!options.skipGoogleTasks) {
        syncGoogleTasks({ silent: true, minIntervalMs: options.silent ? 60000 : 0 });
      }
      return result;
    } catch (err) {
      console.error('Sync failed:', err);
      syncState.inFlight = false;
      setSyncStatus(navigator.onLine ? 'error' : 'offline', err.message);
      if (!options.silent) {
        toast(`Sync error: ${err.message}`, 'error');
      }
      return null;
    }
  }

  // --------------------------------------------------------------------------
  // GOOGLE TASKS TWO-WAY SYNC (Apps Script Tasks API)
  // --------------------------------------------------------------------------
  const gTasksSyncState = {
    status: 'idle', // idle | syncing | synced | error
    lastError: '',
    lastSyncMs: 0,
    inFlight: false,
  };

  function updateGTasksSyncIndicators() {
    const labelMap = {
      idle: 'Sync Google Tasks',
      syncing: 'Syncing…',
      synced: 'Tasks Synced',
      error: 'Tasks Error',
    };
    const text = labelMap[gTasksSyncState.status] || 'Sync Google Tasks';
    document.querySelectorAll('[data-gtasks-sync-btn]').forEach((btn) => {
      const textEl = btn.querySelector('[data-gtasks-label]');
      if (textEl) textEl.textContent = text;
      else btn.textContent = text;
      btn.disabled = gTasksSyncState.inFlight;
      btn.dataset.status = gTasksSyncState.status;
      btn.title = gTasksSyncState.status === 'error' && gTasksSyncState.lastError
        ? `Google Tasks sync error: ${gTasksSyncState.lastError}`
        : gTasksSyncState.lastSyncMs > 0
          ? `Last synced ${new Date(gTasksSyncState.lastSyncMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
          : 'Two-way sync with Google Tasks';
    });
  }

  async function syncGoogleTasks(options = {}) {
    if (!isConfigured()) {
      if (!options.silent) openSettingsModal();
      return null;
    }
    if (!navigator.onLine) {
      if (!options.silent) toast('You are offline — Google Tasks sync paused.', 'default');
      return null;
    }
    if (gTasksSyncState.inFlight) return null;

    const minInterval = Number(options.minIntervalMs) || 0;
    if (minInterval > 0 && Date.now() - gTasksSyncState.lastSyncMs < minInterval) {
      return null;
    }

    gTasksSyncState.inFlight = true;
    gTasksSyncState.status = 'syncing';
    gTasksSyncState.lastError = '';
    updateGTasksSyncIndicators();

    // Snapshot dirty local Tasks so offline adds/edits/deletes mirror immediately
    const dirtyIds = (state._meta.dirty && Array.isArray(state._meta.dirty.Tasks))
      ? state._meta.dirty.Tasks.slice()
      : [];
    const sentSnapshots = [];
    const taskPayload = dirtyIds
      .map((id) => state.Tasks.find((t) => t.id === id))
      .filter(Boolean)
      .map((t) => {
        sentSnapshots.push({ key: t.id, updatedAt: t.updatedAt });
        return Object.assign({}, t);
      });

    try {
      const result = await apiPost({
        action: 'syncGoogleTasks',
        tasks: taskPayload,
      });

      const returnedTasks = Array.isArray(result.tasks)
        ? result.tasks
        : (Array.isArray(result.allTasks) ? result.allTasks : []);

      // LWW merge returned tasks & tombstones silently (NEVER triggers completion-fx.js)
      if (returnedTasks.length > 0) {
        mergeServerData({ Tasks: returnedTasks });
      }
      pruneDeletedTasksFromTriage();

      sentSnapshots.forEach((snap) => clearDirtyEntry('Tasks', snap.key, snap.updatedAt));

      gTasksSyncState.inFlight = false;
      gTasksSyncState.status = 'synced';
      gTasksSyncState.lastSyncMs = Date.now();
      updateGTasksSyncIndicators();

      persistState();
      emitChange();
      scheduleWidgetSnapshotExport({ immediate: true, force: true });

      if (!options.silent) {
        const st = result.stats || {};
        const total = (Number(st.pushed) || 0) + (Number(st.pulled) || 0) + (Number(st.deleted) || 0);
        toast(
          total > 0
            ? `Google Tasks synced (${st.pushed || 0} pushed · ${st.pulled || 0} pulled · ${st.deleted || 0} deleted)`
            : 'Google Tasks synced — up to date',
          'success'
        );
      }
      return result;
    } catch (err) {
      console.error('Google Tasks sync failed:', err);
      gTasksSyncState.inFlight = false;
      gTasksSyncState.status = 'error';
      gTasksSyncState.lastError = err.message || 'Sync error';
      updateGTasksSyncIndicators();
      if (!options.silent) {
        toast(`Google Tasks error: ${gTasksSyncState.lastError}`, 'error', 5000);
      }
      return null;
    }
  }

  async function testConnection() {
    const urlInput = document.getElementById('settingApiUrl').value.trim();
    const keyInput = document.getElementById('settingSecretKey').value;
    const statusBox = document.getElementById('settingsTestStatus');

    if (!urlInput || !keyInput) {
      showSettingsBanner(statusBox, 'danger', 'Please enter both the Web App URL and Secret Sync Key.');
      return;
    }

    showSettingsBanner(statusBox, '', 'Testing connection to Apps Script…');
    try {
      const res = await fetch(urlInput, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        redirect: 'follow',
        body: JSON.stringify({ action: 'ping', secretKey: keyInput }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || 'Authentication failed');
      const tzNote = data.calendarTimeZone ? ` • Calendar TZ: ${data.calendarTimeZone}` : '';
      showSettingsBanner(
        statusBox,
        'success',
        `Connected! Backend v${escapeHtml(data.version || '1.0')}${escapeHtml(tzNote)}.`
      );
    } catch (err) {
      showSettingsBanner(statusBox, 'danger', `Connection failed: ${escapeHtml(err.message)}`);
    }
  }

  function showSettingsBanner(el, variant, message) {
    el.className = `notice-banner${variant ? ' ' + variant : ''}`;
    el.innerHTML = `<span>${escapeHtml(message)}</span>`;
  }

  // --------------------------------------------------------------------------
  // HABIT SCHEDULE & STREAK LOGIC (Rest days never break streaks!)
  // --------------------------------------------------------------------------
  function getHabitScheduleDays(habit) {
    const arr = safeJsonArray(habit.scheduleDaysJson, [0, 1, 2, 3, 4, 5, 6])
      .map(Number)
      .filter((n) => n >= 0 && n <= 6);
    return arr.length > 0 ? arr : [0, 1, 2, 3, 4, 5, 6];
  }

  function isHabitScheduledOn(habit, dateStr) {
    const day = parseLocalDate(dateStr).getDay();
    return getHabitScheduleDays(habit).includes(day);
  }

  function getHabitLog(habitId, dateStr) {
    return state.HabitLogs.find((l) => l.habitId === habitId && l.date === dateStr) || null;
  }

  function setHabitLog(habit, dateStr, value) {
    const isNumeric = habit.type === 'numeric';
    const target = Number(habit.targetValue) || 1;
    const cleanVal = isNumeric ? Math.max(0, Number(value) || 0) : (value ? 1 : 0);
    const completed = isNumeric ? cleanVal >= target : cleanVal >= 1;
    const existing = getHabitLog(habit.id, dateStr);
    const logId = existing ? existing.id : `hlog_${habit.id}_${dateStr}`;

    upsertRecord('HabitLogs', {
      id: logId,
      habitId: habit.id,
      date: dateStr,
      value: cleanVal,
      completed,
    });
  }

  function computeHabitStreak(habit, todayStr = toDateStr()) {
    const schedule = new Set(getHabitScheduleDays(habit));
    const logMap = new Map();
    state.HabitLogs.forEach((l) => {
      if (l.habitId === habit.id) logMap.set(l.date, l);
    });

    let streak = 0;
    for (let offset = 0; offset < 366; offset++) {
      const ds = addDays(todayStr, -offset);
      const dow = parseLocalDate(ds).getDay();
      if (!schedule.has(dow)) continue; // Rest day: never breaks streak

      const log = logMap.get(ds);
      const done = Boolean(log && log.completed);
      if (done) {
        streak++;
      } else if (offset === 0) {
        // Grace period for today if not yet logged
        continue;
      } else {
        break;
      }
    }
    return streak;
  }

  // --------------------------------------------------------------------------
  // MANDALA LOOKUP HELPERS (Used by Tasks, Habits, & Phase 3 rollup)
  // --------------------------------------------------------------------------
  function getMandalaGoalLabel(cellId) {
    if (!cellId) return null;
    const cell = state.Mandala.find((c) => c.cellId === cellId);
    if (!cell) return null;
    const pillar = cell.pillarIndex >= 0
      ? state.Mandala.find((p) => p.type === 'pillar' && Number(p.pillarIndex) === Number(cell.pillarIndex))
      : null;
    const label = cell.title || (cell.type === 'goal' ? `Goal ${(Number(cell.goalIndex) || 0) + 1}` : cell.cellId);
    return {
      title: label,
      pillarTitle: pillar ? pillar.title : '',
      color: safeColor(cell.color || (pillar && pillar.color), '#0f766e'),
    };
  }

  function populateMandalaSelect(selectEl, selectedId = '') {
    if (!selectEl) return;
    const pillars = state.Mandala
      .filter((c) => c.type === 'pillar')
      .sort((a, b) => Number(a.pillarIndex) - Number(b.pillarIndex));

    let html = `<option value="">None</option>`;
    pillars.forEach((p) => {
      const goals = state.Mandala
        .filter((g) => g.type === 'goal' && Number(g.pillarIndex) === Number(p.pillarIndex))
        .sort((a, b) => Number(a.goalIndex) - Number(b.goalIndex));
      const namedGoals = goals.filter((g) => g.title && g.title.trim());
      html += `<optgroup label="${escapeHtml(p.title)}">`;
      html += `<option value="${escapeHtml(p.cellId)}"${selectedId === p.cellId ? ' selected' : ''}>[Pillar] ${escapeHtml(p.title)}</option>`;
      (namedGoals.length ? namedGoals : goals).forEach((g) => {
        const label = g.title && g.title.trim() ? g.title.trim() : `Goal ${Number(g.goalIndex) + 1}`;
        html += `<option value="${escapeHtml(g.cellId)}"${selectedId === g.cellId ? ' selected' : ''}>${escapeHtml(label)}</option>`;
      });
      html += `</optgroup>`;
    });
    selectEl.innerHTML = html;
  }

  // --------------------------------------------------------------------------
  // NAVIGATION & THEME
  // --------------------------------------------------------------------------
  let currentView = 'today';
  let isBooted = false;
  const viewRenderers = {};

  function registerViewRenderer(viewName, fn) {
    viewRenderers[viewName] = fn;
    if (isBooted && currentView === viewName) {
      fn();
    }
  }

  function navigateTo(viewName) {
    if (!VIEW_TITLES[viewName]) viewName = 'today';
    currentView = viewName;

    document.querySelectorAll('.view-section').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `view-${viewName}`);
    });
    document.querySelectorAll('[data-view]').forEach((btn) => {
      if (btn.closest('.sheet-menu')) return;
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });
    const moreBtn = document.getElementById('mobileMoreBtn');
    if (moreBtn) {
      moreBtn.classList.toggle('active', ['calendar', 'journal', 'vision', 'books', 'review'].includes(viewName));
    }

    const mobileTitle = document.getElementById('mobileHeaderTitle');
    if (mobileTitle) mobileTitle.textContent = VIEW_TITLES[viewName];

    if (location.hash !== `#${viewName}`) {
      history.replaceState(null, '', `#${viewName}`);
    }

    renderCurrentView();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  const THEME_ORDER = ['light', 'dark', 'sepia'];
  const THEME_META_COLOR = { light: '#eef2ef', dark: '#0d1312', sepia: '#ebe2d2' };
  const THEME_LABELS = { light: 'Theme: Light', dark: 'Theme: Dark', sepia: 'Theme: Sepia' };
  const THEME_ICON_PATHS = {
    light: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2m-7.07-14.07 1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2m-14.07 7.07-1.41 1.41m14.14-14.14-1.41 1.41"/>',
    dark: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    sepia: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/><path d="M8 7h6M8 11h8"/>',
  };

  function getTheme() {
    const t = document.documentElement.getAttribute('data-theme');
    return THEME_ORDER.includes(t) ? t : 'light';
  }

  function setTheme(theme) {
    const next = THEME_ORDER.includes(theme) ? theme : 'light';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem(STORAGE_KEYS.THEME, next);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_META_COLOR[next]);
    updateThemeButtons(next);
    if (isBooted) scheduleWidgetSnapshotExport({ immediate: true });
    return next;
  }

  function toggleTheme() {
    const current = getTheme();
    const nextIdx = (THEME_ORDER.indexOf(current) + 1) % THEME_ORDER.length;
    return setTheme(THEME_ORDER[nextIdx]);
  }

  function updateThemeButtons(theme) {
    const safe = THEME_ORDER.includes(theme) ? theme : 'light';
    const label = THEME_LABELS[safe];
    const icon = THEME_ICON_PATHS[safe];
    document.querySelectorAll('[data-theme-label]').forEach((el) => { el.textContent = label; });
    document.querySelectorAll('[data-theme-icon]').forEach((svg) => { svg.innerHTML = icon; });
    document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
      const isSelected = btn.getAttribute('data-theme-choice') === safe;
      btn.classList.toggle('active', isSelected);
      btn.setAttribute('aria-pressed', String(isSelected));
    });
    const heroBtn = document.getElementById('heroThemeBtn');
    if (heroBtn) {
      heroBtn.setAttribute('title', `${label} — click to cycle`);
      heroBtn.setAttribute('aria-label', `${label} — click to cycle`);
    }
    const mobileBtn = document.getElementById('mobileThemeBtn');
    if (mobileBtn) {
      mobileBtn.setAttribute('title', `${label} — click to cycle`);
      mobileBtn.setAttribute('aria-label', `${label} — click to cycle`);
    }
  }

  // --------------------------------------------------------------------------
  // TOASTS (supports optional action button, e.g. 5-second Undo)
  // --------------------------------------------------------------------------
  function toast(message, variant = 'default', duration = 3400, action = null) {
    const stack = document.getElementById('toastStack');
    if (!stack) return;
    const el = document.createElement('div');
    el.className = `toast ${variant}`;

    const msgSpan = document.createElement('span');
    msgSpan.className = 'toast-msg';
    msgSpan.textContent = message;
    el.appendChild(msgSpan);

    let dismissed = false;
    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      clearTimeout(timer);
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
      el.style.transition = 'opacity 140ms, transform 140ms';
      setTimeout(() => el.remove(), 160);
    };

    if (action && action.label && typeof action.onClick === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toast-action';
      btn.textContent = action.label;
      btn.addEventListener('click', () => {
        try { action.onClick(); } catch (err) { console.error(err); }
        dismiss();
      });
      el.appendChild(btn);
    }

    stack.appendChild(el);
    const timer = setTimeout(dismiss, duration);
  }

  /**
   * Soft-deletes a record immediately and shows a 5-second Undo toast that
   * restores the exact record with a fresh updatedAt timestamp (so LWW syncs cleanly).
   */
  function softDeleteWithUndo(table, id, message, hooks = {}) {
    const pk = TABLE_PK[table];
    const existing = state[table].find((r) => r[pk] === id);
    if (!existing) return false;
    const snapshot = Object.assign({}, existing);
    softDeleteRecord(table, id);
    if (typeof hooks.onDelete === 'function') hooks.onDelete(snapshot);

    toast(message || 'Item deleted', 'default', 5000, {
      label: 'Undo',
      onClick: () => {
        // Fresh updatedAt guarantees the restored record beats the delete tombstone in LWW sync
        upsertRecord(table, Object.assign({}, snapshot, { deleted: false }));
        if (typeof hooks.onRestore === 'function') hooks.onRestore(snapshot);
        toast('Restored', 'success', 2200);
      },
    });
    return true;
  }

  // --------------------------------------------------------------------------
  // RENDER: VIEW DISPATCHER & BADGES
  // --------------------------------------------------------------------------
  function getReadingPace(finishedCount) {
    const yr = get2027Progress();
    let expectedWeek = 0;
    if (yr.phase === 'during') expectedWeek = Math.min(52, Math.max(1, Math.ceil(yr.dayOfYear / 7)));
    else if (yr.phase === 'after') expectedWeek = 52;
    const delta = finishedCount - expectedWeek;
    if (yr.phase === 'before' && finishedCount === 0) {
      return { expectedWeek: 0, delta: 0, label: 'Starts Jan 1', status: 'neutral', phase: yr.phase };
    }
    if (delta > 0) return { expectedWeek, delta, label: `Ahead +${delta}`, status: 'ahead', phase: yr.phase };
    if (delta === 0) return { expectedWeek, delta: 0, label: 'On Track', status: 'on-track', phase: yr.phase };
    return { expectedWeek, delta, label: `Behind ${delta}`, status: 'behind', phase: yr.phase };
  }

  function updateNavBadges() {
    const today = toDateStr();
    const openTodayTasks = getActive('Tasks').filter((t) => !t.completed && t.dueDate && t.dueDate <= today).length;
    const pendingHabits = getActive('Habits').filter((h) => {
      if (!isHabitScheduledOn(h, today)) return false;
      const log = getHabitLog(h.id, today);
      return !(log && log.completed);
    }).length;
    const finishedBooks = getActive('Books').filter((b) => b.status === 'finished').length;

    const tb = document.getElementById('navBadgeTasks');
    if (tb) tb.textContent = String(openTodayTasks);
    const hb = document.getElementById('navBadgeHabits');
    if (hb) hb.textContent = String(pendingHabits);
    const bb = document.getElementById('navBadgeBooks');
    if (bb) bb.textContent = `${finishedBooks}/52`;
  }

  let quickTaskDraft = '';

  function renderCurrentView() {
    const activeEl = document.activeElement;
    const wasQuickInput = activeEl && (activeEl.id === 'todayQuickTaskInput' || activeEl.id === 'tasksQuickAddInput');
    const activeInputId = wasQuickInput ? activeEl.id : null;
    const selStart = wasQuickInput ? activeEl.selectionStart : null;
    if (wasQuickInput) quickTaskDraft = activeEl.value;

    updateNavBadges();
    updateSyncIndicators();
    const fn = viewRenderers[currentView];
    if (fn) fn();

    if (activeInputId) {
      const nextInput = document.getElementById(activeInputId);
      if (nextInput) {
        nextInput.value = quickTaskDraft;
        nextInput.focus();
        if (selStart !== null) {
          try { nextInput.setSelectionRange(selStart, selStart); } catch {}
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // RENDER: TODAY COMMAND CENTER
  // --------------------------------------------------------------------------
  const expandedTaskIds = new Set();

  // --------------------------------------------------------------------------
  // ENERGY & FOCUS TRIAGE (selection/filtering only, Asia/Baghdad keyed)
  // --------------------------------------------------------------------------
  const TRIAGE_TIMEOUT_MS = 45000;
  const TRIAGE_HEAVY_RE = /\b(write|build|design|report|plan|study|review|finish|prepare|research|audit|project|chapter|exam|refactor|budget|analyze|proposal|slides|deck|document)\b|اكتب|خطة|خطه|دراسة|دراسه|تقرير|مشروع|مراجعة|مراجعه|تجهيز|امتحان|بحث|تحليل|عرض/i;
  const TRIAGE_LIGHT_RE = /\b(call|text|email|buy|pay|send|check|drink|water|book|order|reply|pick|drop|wash|clean|print|message|dm)\b|اتصل|اشتري|دز|ارسل|ادفع|شيك|رسالة|رساله|كاكو|ماء|مي|اطلب|خذ/i;

  const triageRuntime = {
    isTriaging: false,
    deferredExpanded: false,
    reqSeq: 0,
  };

  function getTodayBaghdadDate() {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Baghdad',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(new Date());
      const y = parts.find((p) => p.type === 'year')?.value;
      const m = parts.find((p) => p.type === 'month')?.value;
      const d = parts.find((p) => p.type === 'day')?.value;
      if (y && m && d) return `${y}-${m}-${d}`;
    } catch {
      // Fallback to device local date
    }
    return toDateStr();
  }

  function clampPct(v, fallback = 70) {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(0, Math.min(100, Math.round(n)));
  }

  function getEnergyCheckin(dateStr = getTodayBaghdadDate()) {
    const map = state._meta && state._meta.energyCheckins && typeof state._meta.energyCheckins === 'object'
      ? state._meta.energyCheckins
      : {};
    const entry = map[dateStr];
    if (!entry || typeof entry !== 'object') {
      return { energyPct: 70, focusPct: 70, triage: null, updatedAt: null };
    }
    return {
      energyPct: clampPct(entry.energyPct, 70),
      focusPct: clampPct(entry.focusPct, 70),
      triage: entry.triage && typeof entry.triage === 'object' ? entry.triage : null,
      updatedAt: entry.updatedAt || null,
    };
  }

  function saveEnergyCheckin(dateStr, patch) {
    if (!state._meta.energyCheckins || typeof state._meta.energyCheckins !== 'object') {
      state._meta.energyCheckins = {};
    }
    const prev = getEnergyCheckin(dateStr);
    const next = {
      energyPct: patch.energyPct !== undefined ? clampPct(patch.energyPct, prev.energyPct) : prev.energyPct,
      focusPct: patch.focusPct !== undefined ? clampPct(patch.focusPct, prev.focusPct) : prev.focusPct,
      triage: patch.triage !== undefined ? patch.triage : prev.triage,
      updatedAt: nowIso(),
    };
    state._meta.energyCheckins[dateStr] = next;

    // Keep last 30 days so localStorage stays compact
    const keys = Object.keys(state._meta.energyCheckins).sort();
    while (keys.length > 30) {
      const oldest = keys.shift();
      delete state._meta.energyCheckins[oldest];
    }

    persistState();
    return next;
  }

  function getTriageMode(energyPct, focusPct) {
    const cap = Math.round(energyPct * 0.55 + focusPct * 0.45);
    if (cap >= 65) return { key: 'peak', label: 'Peak Mode', cap };
    if (cap >= 40) return { key: 'steady', label: 'Steady Mode', cap };
    return { key: 'low', label: 'Low-Energy Mode', cap };
  }

  function estimateTaskEffort(task) {
    const title = String(task.title || '').trim();
    const subCount = safeJsonArray(task.subtasksJson).length;
    if (TRIAGE_LIGHT_RE.test(title) && title.length <= 42 && subCount === 0) return 'light';
    if (TRIAGE_HEAVY_RE.test(title) || title.length >= 38 || subCount >= 3 || (task.priority === 'high' && subCount === 0 && title.length >= 18)) {
      return 'heavy';
    }
    if (title.length <= 22 && task.priority !== 'high' && subCount === 0) return 'light';
    return 'medium';
  }

  function buildLocalTriage(openTasks, energyPct, focusPct, mitSet, todayStr) {
    const mode = getTriageMode(energyPct, focusPct);
    const recommendedIds = [];
    const deferredIds = [];

    const effortRank = { light: 0, medium: 1, heavy: 2 };
    const prioRank = { high: 0, medium: 1, low: 2 };

    const sorted = openTasks.slice().sort((a, b) => {
      const aMit = mitSet.has(a.id) ? 0 : 1;
      const bMit = mitSet.has(b.id) ? 0 : 1;
      if (aMit !== bMit) return aMit - bMit;

      const aOver = a.dueDate && a.dueDate < todayStr ? 0 : 1;
      const bOver = b.dueDate && b.dueDate < todayStr ? 0 : 1;
      if (aOver !== bOver) return aOver - bOver;

      if (mode.key === 'low') {
        const ea = effortRank[estimateTaskEffort(a)];
        const eb = effortRank[estimateTaskEffort(b)];
        if (ea !== eb) return ea - eb;
      }
      const pa = prioRank[a.priority] ?? 1;
      const pb = prioRank[b.priority] ?? 1;
      if (pa !== pb) return pa - pb;
      return (a.title || '').localeCompare(b.title || '');
    });

    sorted.forEach((t) => {
      const effort = estimateTaskEffort(t);
      const isMit = mitSet.has(t.id);
      const isOverdue = Boolean(t.dueDate && t.dueDate < todayStr);

      let defer = false;
      if (!isMit && !isOverdue) {
        if (mode.key === 'low' && (effort === 'heavy' || (effort === 'medium' && t.priority === 'low'))) {
          defer = true;
        } else if (mode.key === 'steady' && effort === 'heavy' && t.priority === 'low') {
          defer = true;
        }
      }

      if (defer) deferredIds.push(t.id);
      else recommendedIds.push(t.id);
    });

    return {
      recommendedIds,
      deferredIds,
      energyPct,
      focusPct,
      source: 'local',
      updatedAt: nowIso(),
    };
  }

  function triageWithTimeout(promise, ms) {
    let timer = null;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('AI triage timed out')), ms);
    });
    return Promise.race([promise, timeout]).finally(() => {
      if (timer) clearTimeout(timer);
    });
  }

  function partitionTodayTasks(todayTasks, checkin, mitSet, todayStr) {
    const open = todayTasks.filter((t) => !t.completed);
    const done = todayTasks.filter((t) => t.completed);
    const triage = checkin && checkin.triage;

    if (!triage || !Array.isArray(triage.recommendedIds) || !Array.isArray(triage.deferredIds)) {
      return { hasTriage: false, fitTasks: open, deferredTasks: [], doneTasks: done };
    }

    const recIndex = new Map();
    triage.recommendedIds.forEach((id, i) => recIndex.set(id, i));
    const defSet = new Set(triage.deferredIds);

    const fitTasks = [];
    const deferredTasks = [];

    open.forEach((t) => {
      if (defSet.has(t.id) && !mitSet.has(t.id)) {
        deferredTasks.push(t);
      } else {
        fitTasks.push(t);
      }
    });

    fitTasks.sort((a, b) => {
      const aMit = mitSet.has(a.id) ? 0 : 1;
      const bMit = mitSet.has(b.id) ? 0 : 1;
      if (aMit !== bMit) return aMit - bMit;
      const ia = recIndex.has(a.id) ? recIndex.get(a.id) : 9999;
      const ib = recIndex.has(b.id) ? recIndex.get(b.id) : 9999;
      if (ia !== ib) return ia - ib;
      return sortTasks(a, b, todayStr);
    });

    return { hasTriage: true, fitTasks, deferredTasks, doneTasks: done };
  }

  function renderEnergyTriageCardHtml(checkin, allTodayTasks, mitSet) {
    const energy = checkin.energyPct;
    const focus = checkin.focusPct;
    const mode = getTriageMode(energy, focus);
    const triage = checkin.triage;
    const openTasks = allTodayTasks.filter((t) => !t.completed);

    const fitCount = triage
      ? openTasks.filter((t) => mitSet.has(t.id) || !(triage.deferredIds || []).includes(t.id)).length
      : openTasks.length;
    const defCount = triage
      ? openTasks.filter((t) => !mitSet.has(t.id) && (triage.deferredIds || []).includes(t.id)).length
      : 0;

    return `
      <div class="today-controls-strip" id="energyTriageCard" aria-label="Energy, focus, and timer controls">
        <div class="today-sliders-inline">
          <div class="operate-slider-inline">
            <label for="energySlider" class="operate-slider-label">Energy</label>
            <input type="range" id="energySlider" class="triage-range" min="0" max="100" step="5" value="${energy}" style="--fill:${energy}%" aria-label="Energy percentage" />
            <span class="operate-slider-val tabular" id="energyValReadout">${energy}%</span>
          </div>
          <div class="operate-slider-inline">
            <label for="focusSlider" class="operate-slider-label">Focus</label>
            <input type="range" id="focusSlider" class="triage-range" min="0" max="100" step="5" value="${focus}" style="--fill:${focus}%" aria-label="Focus percentage" />
            <span class="operate-slider-val tabular" id="focusValReadout">${focus}%</span>
          </div>
        </div>
        <div class="today-triage-right">
          <span class="triage-mode-chip mode-${escapeHtml(mode.key)}" id="triageModeChip">${escapeHtml(mode.label)}</span>
          ${triage ? `
            <button type="button" class="today-fit-toggle tabular" id="triageBarDeferredJumpBtn" title="Toggle Deferred list">
              Fit ${fitCount}${defCount > 0 ? ` · Def ${defCount}` : ''}
            </button>
            <button type="button" class="btn btn-ghost btn-sm today-triage-clear" id="triageResetBtn" aria-label="Clear triage">Clear</button>
          ` : ''}
          <button type="button" class="btn btn-primary btn-sm" id="triageAiBtn"${triageRuntime.isTriaging ? ' disabled' : ''}>
            ${triageRuntime.isTriaging ? 'Triaging…' : 'Triage with AI'}
          </button>
          <div class="today-focus-popover-wrap">
            <button type="button" class="today-focus-chip" id="todayFocusPopoverBtn" aria-expanded="false" aria-controls="todayFocusPopover" title="Start a focus session">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
              <span>Focus</span>
            </button>
            <div class="today-focus-popover hidden" id="todayFocusPopover" role="menu" aria-label="Focus timer presets">
              <div class="today-fp-label">Focus Session</div>
              <div class="today-fp-grid">
                <button type="button" class="focus-preset-btn" data-today-fp="25">25m</button>
                <button type="button" class="focus-preset-btn" data-today-fp="50">50m</button>
                <button type="button" class="focus-preset-btn" data-today-fp="90">90m</button>
                <button type="button" class="focus-preset-btn" data-today-fp="10">10m</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  async function runEnergyTriage(openTasks, mitSet, todayStr) {
    const baghdadToday = getTodayBaghdadDate();
    const checkin = getEnergyCheckin(baghdadToday);
    const { energyPct, focusPct } = checkin;

    if (openTasks.length === 0) {
      toast('No open tasks for today to triage.', 'default');
      return;
    }

    const mySeq = ++triageRuntime.reqSeq;

    // Offline or unconfigured -> deterministic local fallback immediately
    if (!isConfigured() || !navigator.onLine) {
      const localRes = buildLocalTriage(openTasks, energyPct, focusPct, mitSet, todayStr);
      saveEnergyCheckin(baghdadToday, { energyPct, focusPct, triage: localRes });
      renderToday();
      toast(
        !navigator.onLine
          ? 'Offline — applied local energy & focus triage'
          : 'Connect Apps Script for AI triage (using local fallback)',
        'default',
        3200
      );
      return;
    }

    triageRuntime.isTriaging = true;
    renderToday();

    const compactPayload = openTasks.slice(0, 40).map((t) => ({
      id: t.id,
      title: t.title,
      priority: t.priority || 'medium',
      dueDate: t.dueDate || '',
      startTime: t.startTime || '',
      subtasksCount: safeJsonArray(t.subtasksJson).length,
    }));

    try {
      const res = await triageWithTimeout(
        apiPost({
          action: 'triageTasks',
          energyPct,
          focusPct,
          today: baghdadToday,
          timezone: 'Asia/Baghdad',
          tasks: compactPayload,
        }),
        TRIAGE_TIMEOUT_MS
      );

      if (mySeq !== triageRuntime.reqSeq) return;

      const triageData = {
        recommendedIds: Array.isArray(res.recommendedIds) ? res.recommendedIds : [],
        deferredIds: Array.isArray(res.deferredIds) ? res.deferredIds : [],
        energyPct,
        focusPct,
        source: 'ai',
        updatedAt: nowIso(),
      };
      saveEnergyCheckin(baghdadToday, { energyPct, focusPct, triage: triageData });
      toast('Tasks triaged with AI', 'success', 2600);
    } catch (err) {
      if (mySeq !== triageRuntime.reqSeq) return;
      const localRes = buildLocalTriage(openTasks, energyPct, focusPct, mitSet, todayStr);
      saveEnergyCheckin(baghdadToday, { energyPct, focusPct, triage: localRes });
      toast(`Using local triage (${err.message || 'AI unavailable'})`, 'default', 4000);
    } finally {
      if (mySeq === triageRuntime.reqSeq) {
        triageRuntime.isTriaging = false;
        renderToday();
      }
    }
  }

  function renderToday() {
    const container = document.getElementById('view-today');
    if (!container) return;
    if (isBooted) scheduleWidgetSnapshotExport();

    const today = toDateStr();
    const nowDate = new Date();
    const fullDateLabel = nowDate.toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
    const yr = get2027Progress();

    // Today's tasks (due today, overdue, pinned MIT for today, plus completed today)
    const allTasks = getActive('Tasks');
    const todayTasks = allTasks
      .filter((t) => {
        if (!t.completed) {
          return t.dueDate === today
            || (t.dueDate && t.dueDate < today)
            || Boolean(window.LifeOS.discipline?.isMitPinned(t.id, today));
        }
        return t.dueDate === today || (t.completedAt && t.completedAt.slice(0, 10) === today);
      })
      .sort((a, b) => sortTasks(a, b, today));

    const todayTasksDone = todayTasks.filter((t) => t.completed).length;

    // Today's habits (scheduled for today's weekday)
    const allHabits = getActive('Habits');
    const scheduledHabits = allHabits.filter((h) => isHabitScheduledOn(h, today));
    const restCount = allHabits.length - scheduledHabits.length;
    const habitsDone = scheduledHabits.filter((h) => {
      const log = getHabitLog(h.id, today);
      return Boolean(log && log.completed);
    }).length;

    // Today's schedule (CalendarEvents + time-blocked tasks)
    const calEvents = getActive('CalendarEvents').filter((ev) => ev.date === today);
    const timeBlockedTasks = allTasks.filter((t) => t.dueDate === today && t.startTime);
    const scheduleItems = [
      ...calEvents.map((ev) => ({
        kind: ev.source === 'google' ? 'google' : 'app',
        title: ev.title,
        startTime: ev.startTime || '',
        endTime: ev.endTime || '',
        meta: ev.source === 'google' ? 'Google Calendar' : 'Calendar Event',
      })),
      ...timeBlockedTasks.map((t) => ({
        kind: 'task',
        title: t.title,
        startTime: t.startTime,
        endTime: t.endTime || '',
        meta: t.completed ? 'Task • Completed' : 'Time-blocked Task',
        completed: t.completed,
      })),
    ].sort((a, b) => {
      if (!a.startTime && b.startTime) return -1;
      if (a.startTime && !b.startTime) return 1;
      return (a.startTime || '').localeCompare(b.startTime || '');
    });

    // Today's journal meta
    const todayJournal = getActive('JournalMeta').find((j) => j.date === today) || {};

    const syncLabelMap = {
      unconfigured: 'Setup',
      synced: getDirtyCount() > 0 ? 'Pending' : 'Synced',
      syncing: 'Syncing…',
      offline: 'Offline',
      error: 'Error',
    };

    const progressHeading = yr.phase === 'before'
      ? `${yr.daysUntil} day${yr.daysUntil === 1 ? '' : 's'} until 2027`
      : yr.phase === 'after'
        ? '2027 Complete'
        : `Day ${yr.dayOfYear} of ${yr.totalDays}`;

    const currentTheme = getTheme();
    const dayClosed = Boolean(window.LifeOS.discipline?.isDayClosed(today));
    const todayMvd = window.LifeOS.discipline?.getMvdForDate?.(today) || null;
    const isMvdToday = Boolean(todayMvd && todayMvd.enabled);
    const baghdadToday = getTodayBaghdadDate();
    const energyCheckin = getEnergyCheckin(baghdadToday);
    const mitIdsToday = window.LifeOS.discipline?.getMitsForDate?.(today) || [];
    const mitSet = new Set(mitIdsToday);
    const triagePartition = partitionTodayTasks(todayTasks, energyCheckin, mitSet, today);

    const shortDateLabel = nowDate.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });

    container.innerHTML = `
      <div class="today-operate today-v64 today-v66">
        <!-- Slim 1-Row Sticky Header ONLY -->
        <header class="operate-topbar today-sticky-header" aria-label="Today header">
          <div class="today-sticky-left">
            <h1 class="today-greeting">${escapeHtml(getGreeting())}</h1>
            <span class="today-header-sep" aria-hidden="true">·</span>
            <span class="today-header-meta tabular" title="${escapeHtml(fullDateLabel)}">${escapeHtml(shortDateLabel)}</span>
            ${isMvdToday ? '<span class="mvd-hero-chip">MVD</span>' : ''}
          </div>

          <div class="today-sticky-right">
            <div class="today-counters tabular" aria-label="Today progress">
              <span><strong>${todayTasksDone}/${todayTasks.length}</strong> tasks</span>
              <span class="today-header-sep" aria-hidden="true">·</span>
              <span><strong>${habitsDone}/${scheduledHabits.length}</strong> habits</span>
            </div>
            <button type="button" class="btn btn-secondary btn-sm shutdown-btn${dayClosed ? ' closed' : ''}" id="closeDayBtn" title="${dayClosed ? 'Edit evening shutdown' : 'Run 2-minute evening shutdown'}">
              ${dayClosed
                ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg> Closed'
                : 'Close Day'}
            </button>
            <button type="button" class="icon-btn bordered sm today-theme-btn" id="heroThemeBtn" title="${escapeHtml(THEME_LABELS[currentTheme])} — click to cycle" aria-label="${escapeHtml(THEME_LABELS[currentTheme])} — click to cycle">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" data-theme-icon>${THEME_ICON_PATHS[currentTheme]}</svg>
            </button>
            <button type="button" class="sync-pill" data-sync-pill data-status="${escapeHtml(syncState.status)}" id="heroSyncPill">
              <span class="sync-dot"></span>
              <span class="sync-text-label">${escapeHtml(syncLabelMap[syncState.status] || 'Sync')}</span>
            </button>
          </div>
        </header>

        <!-- Non-Sticky Scrolling Triage & Focus Strip -->
        ${renderEnergyTriageCardHtml(energyCheckin, todayTasks, mitSet)}

        <!-- 2-Column Operate Grid (~60% Left | ~40% Right at >= 900px, stacked on mobile) -->
        <div class="today-2col-grid">
          <!-- Left Column (~60%): Quick-add, Fit for Now, Deferred, 1-line Q1 anchor bar -->
          <div class="today-col-tasks">
            <section class="operate-panel" aria-label="Fit for Now task queue">
              <div class="operate-panel-head today-panel-head">
                <div class="today-panel-title-wrap">
                  <h2 class="card-title">
                    ${triagePartition.hasTriage ? 'Fit for Now' : "Today's Tasks"}
                    <span class="operate-count-pill tabular">${triagePartition.hasTriage ? triagePartition.fitTasks.length : todayTasks.filter((t) => !t.completed).length}</span>
                  </h2>
                </div>
                <button type="button" class="btn btn-ghost btn-sm" data-goto="tasks">All Tasks →</button>
              </div>

              <form id="todayQuickTaskForm" class="quick-add-bar operate-quick-add">
                <input id="todayQuickTaskInput" type="text" class="input rtl-safe bidi-auto" dir="auto" placeholder="Quick-add a task for today…" maxlength="200" autocomplete="off" />
                <button type="submit" class="btn btn-primary">Add</button>
              </form>

              <div class="task-list" id="todayTaskList">
                ${todayTasks.length > 0
                  ? (triagePartition.hasTriage
                    ? `
                      ${triagePartition.fitTasks.length > 0
                        ? triagePartition.fitTasks.map((t) => renderTaskRowHtml(t, today)).join('')
                        : (triagePartition.deferredTasks.length > 0
                          ? `<div class="empty-state" style="padding:14px 10px;"><p style="margin:0;">All open tasks are deferred — expand Deferred below to pull one back.</p></div>`
                          : '')}
                      ${triagePartition.doneTasks.length > 0
                        ? `<div class="operate-sub-divider"><span>Completed</span><span class="tabular">${triagePartition.doneTasks.length}</span></div>
                           ${triagePartition.doneTasks.map((t) => renderTaskRowHtml(t, today)).join('')}`
                        : ''}
                      ${triagePartition.deferredTasks.length > 0
                        ? `<div class="triage-deferred-box">
                            <button type="button" class="triage-deferred-toggle" id="triageDeferredToggleBtn" aria-expanded="${triageRuntime.deferredExpanded ? 'true' : 'false'}">
                              <span>Deferred (<span class="tabular">${triagePartition.deferredTasks.length}</span>)</span>
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="transform:rotate(${triageRuntime.deferredExpanded ? 180 : 0}deg);transition:transform 0.14s;"><path d="m6 9 6 6 6-6"/></svg>
                            </button>
                            ${triageRuntime.deferredExpanded
                              ? `<div class="triage-deferred-list">${triagePartition.deferredTasks.map((t) => renderTaskRowHtml(t, today)).join('')}</div>`
                              : ''}
                          </div>`
                        : ''}
                    `
                    : todayTasks.map((t) => renderTaskRowHtml(t, today)).join(''))
                  : `<div class="empty-state" style="padding:20px 12px;">
                      <h3>Clear slate for today</h3>
                      <p>Use the quick-add bar above to capture a task.</p>
                      <button type="button" class="btn btn-secondary btn-sm" id="todayAddTaskModalBtn">New Detailed Task</button>
                    </div>`}
              </div>
            </section>

            <!-- Compact 1-Line Q1 2027 Anchor Bar -->
            ${window.LifeOS.discipline?.renderQ1StripHtml?.({ compact: true }) || ''}
          </div>

          <!-- Right Column (~40%): Compact Habits, Time-Axis Schedule, Quick Check-In, Reading -->
          <div class="today-col-habits today-col-rail">
            <section class="operate-panel" aria-label="Today's habits">
              <div class="operate-panel-head today-panel-head">
                <div class="today-panel-title-wrap">
                  <h2 class="card-title">Habits <span class="operate-count-pill tabular">${habitsDone}/${scheduledHabits.length}</span></h2>
                </div>
                <button type="button" class="btn btn-ghost btn-sm" data-goto="habits">Manage →</button>
              </div>
              ${scheduledHabits.length > 0
                ? `<div class="today-habits-strip">
                    ${scheduledHabits.map((h) => renderHabitMiniCardHtml(h, today)).join('')}
                  </div>`
                : `<div class="empty-state" style="padding:16px 12px;">
                    <h3>${allHabits.length > 0 ? 'Rest day!' : 'No habits yet'}</h3>
                    <p>${allHabits.length > 0 ? 'Streaks stay protected today.' : 'Track boolean or numeric daily habits.'}</p>
                    <button type="button" class="btn btn-secondary btn-sm" id="todayAddHabitBtn">New Habit</button>
                  </div>`}
            </section>

            <section class="operate-panel today-schedule-panel" aria-label="Today's schedule">
              <div class="operate-panel-head today-panel-head">
                <div class="today-panel-title-wrap">
                  <h2 class="card-title">Schedule <span class="operate-count-pill tabular">${scheduleItems.length}</span></h2>
                </div>
                <div class="today-panel-head-actions">
                  <button type="button" class="btn btn-ghost btn-sm" id="todaySyncCalBtn" title="Sync Google Calendar">Sync</button>
                  <button type="button" class="btn btn-ghost btn-sm" data-goto="calendar">Calendar →</button>
                </div>
              </div>
              ${scheduleItems.length > 0
                ? `<div class="today-schedule-axis">
                    ${scheduleItems.map((item) => `
                      <div class="axis-slot${item.completed ? ' completed' : ''}">
                        <span class="axis-time tabular">${item.startTime ? escapeHtml(formatTime12(item.startTime)) : 'All day'}</span>
                        <span class="axis-rail" aria-hidden="true">
                          <span class="axis-dot ${escapeHtml(item.kind)}"></span>
                        </span>
                        <div class="axis-body">
                          <div class="axis-title rtl-safe bidi-auto" dir="auto">${escapeHtml(item.title)}</div>
                          <div class="axis-meta tabular">${escapeHtml(item.meta)}${item.endTime ? ` · until ${escapeHtml(formatTime12(item.endTime))}` : ''}</div>
                        </div>
                      </div>
                    `).join('')}
                  </div>`
                : `<div class="today-schedule-empty">
                    <span>No timed blocks or events today.</span>
                    <button type="button" class="btn btn-secondary btn-sm" id="todayEmptyCalBtn">Sync Calendar</button>
                  </div>`}
            </section>

            <section class="operate-panel today-mood-panel" aria-label="Quick check-in">
              <div class="operate-panel-head today-panel-head" style="margin-bottom:8px;">
                <h2 class="card-title" style="font-size:14px;">Quick Check-In</h2>
                <button type="button" class="btn btn-ghost btn-sm" data-goto="journal">Journal →</button>
              </div>
              <div class="rating-pills">
                ${MOODS.map((m) => `
                  <button type="button" class="rating-btn${Number(todayJournal.mood) === m.value ? ' selected' : ''}" data-quick-mood="${m.value}" title="${m.label}" aria-label="${m.label} (${m.value}/5)">
                    ${m.icon}
                    <span class="tabular">${m.value}</span>
                  </button>
                `).join('')}
              </div>
            </section>

            <div class="today-rail-reading">${renderTodayReadingCardHtml()}</div>
          </div>
        </div>
      </div>
    `;

    bindTodayEvents(container, today);
  }

  function renderTodayReadingCardHtml() {
    const allBooks = getActive('Books');
    const finishedCount = allBooks.filter((b) => b.status === 'finished').length;
    const readingBooks = allBooks
      .filter((b) => b.status === 'reading')
      .sort((a, b) => (Number(a.weekNum) || 99) - (Number(b.weekNum) || 99));
    const pace = getReadingPace(finishedCount);

    const safeCover = (url) => {
      const s = String(url || '').trim();
      return (/^https?:\/\//i.test(s) || /^data:image\/(jpeg|png|webp|gif);base64,/i.test(s)) ? s : '';
    };

    const itemsHtml = readingBooks.length > 0
      ? `<div class="today-reading-list">
          ${readingBooks.map((b) => {
            const cur = Math.max(0, Number(b.currentPage) || 0);
            const tot = Math.max(0, Number(b.totalPages) || 0);
            const pct = tot > 0 ? Math.min(100, Math.round((cur / tot) * 100)) : 0;
            const cover = safeCover(b.coverUrl);
            const initials = String(b.title || 'BK').trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase() || 'BK';
            return `
              <div class="today-reading-item">
                <button type="button" class="today-reading-cover" data-today-edit-book="${escapeHtml(b.id)}" aria-label="Edit ${escapeHtml(b.title)}">
                  ${cover
                    ? `<img src="${escapeHtml(cover)}" alt="" loading="lazy" />`
                    : `<span class="tabular">${escapeHtml(initials)}</span>`}
                </button>
                <div class="today-reading-info" data-today-edit-book="${escapeHtml(b.id)}">
                  <div class="today-reading-title rtl-safe" dir="auto">${escapeHtml(b.title || 'Untitled Book')}</div>
                  <div class="today-reading-meta rtl-safe" dir="auto">
                    ${b.author ? `${escapeHtml(b.author)} • ` : ''}<span class="tabular">${cur}${tot > 0 ? `/${tot}` : ''}p${tot > 0 ? ` (${pct}%)` : ''}</span>
                  </div>
                  <div class="progress-track" style="height:4px;margin-top:6px;">
                    <div class="progress-fill" style="width:${pct}%"></div>
                  </div>
                </div>
                <button type="button" class="btn btn-secondary btn-sm tabular" data-today-book-plus10="${escapeHtml(b.id)}" title="Add 10 pages">+10p</button>
              </div>
            `;
          }).join('')}
        </div>`
      : `<div class="today-reading-empty">
          <span>No book currently in progress. Pick one for Week ${pace.expectedWeek || 1} of 2027.</span>
          <button type="button" class="btn btn-secondary btn-sm" id="todayStartBookBtn">Start a Book</button>
        </div>`;

    return `
      <section class="operate-rail-section" aria-label="Currently reading">
        <div class="operate-panel-head">
          <div>
            <h2 class="card-title">Reading <span class="operate-count-pill tabular">${finishedCount}/52</span></h2>
            <p class="card-subtitle">
              <span class="pace-chip pace-${escapeHtml(pace.status)} tabular">${escapeHtml(pace.label)}</span>
              ${pace.expectedWeek > 0 ? ` · W${pace.expectedWeek}/52` : ''}
            </p>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-goto="books">52 Books →</button>
        </div>
        ${itemsHtml}
      </section>
    `;
  }

  function bindTodayEvents(container, today) {
    // Energy & Focus Triage sliders (live input readout; commit reshapes local queue on change)
    const energySlider = container.querySelector('#energySlider');
    const focusSlider = container.querySelector('#focusSlider');
    const energyOut = container.querySelector('#energyValReadout');
    const focusOut = container.querySelector('#focusValReadout');
    const modeChip = container.querySelector('#triageModeChip');

    const getLiveOpenToday = () => {
      const mitIds = window.LifeOS.discipline?.getMitsForDate?.(today) || [];
      const mitSet = new Set(mitIds);
      const open = getActive('Tasks').filter((t) => !t.completed && (
        t.dueDate === today || (t.dueDate && t.dueDate < today) || mitSet.has(t.id)
      ));
      return { open, mitSet };
    };

    const updateSliderVisuals = () => {
      const eVal = clampPct(energySlider?.value, 70);
      const fVal = clampPct(focusSlider?.value, 70);
      if (energySlider) energySlider.style.setProperty('--fill', `${eVal}%`);
      if (focusSlider) focusSlider.style.setProperty('--fill', `${fVal}%`);
      if (energyOut) energyOut.textContent = `${eVal}%`;
      if (focusOut) focusOut.textContent = `${fVal}%`;
      if (modeChip) {
        const m = getTriageMode(eVal, fVal);
        modeChip.className = `triage-mode-chip mode-${m.key}`;
        modeChip.textContent = m.label;
      }
      saveEnergyCheckin(getTodayBaghdadDate(), { energyPct: eVal, focusPct: fVal });
      return { eVal, fVal };
    };

    energySlider?.addEventListener('input', updateSliderVisuals);
    focusSlider?.addEventListener('input', updateSliderVisuals);

    const onSliderCommit = () => {
      const { eVal, fVal } = updateSliderVisuals();
      const baghdadToday = getTodayBaghdadDate();
      const { open, mitSet } = getLiveOpenToday();
      if (open.length > 0) {
        const localRes = buildLocalTriage(open, eVal, fVal, mitSet, today);
        saveEnergyCheckin(baghdadToday, { energyPct: eVal, focusPct: fVal, triage: localRes });
        renderToday();
      }
    };
    energySlider?.addEventListener('change', onSliderCommit);
    focusSlider?.addEventListener('change', onSliderCommit);

    container.querySelector('#triageAiBtn')?.addEventListener('click', () => {
      const { open, mitSet } = getLiveOpenToday();
      runEnergyTriage(open, mitSet, today);
    });

    container.querySelector('#triageResetBtn')?.addEventListener('click', () => {
      saveEnergyCheckin(getTodayBaghdadDate(), { triage: null });
      renderToday();
    });

    container.querySelector('#triageDeferredToggleBtn')?.addEventListener('click', () => {
      triageRuntime.deferredExpanded = !triageRuntime.deferredExpanded;
      renderToday();
    });

    container.querySelector('#triageBarDeferredJumpBtn')?.addEventListener('click', () => {
      triageRuntime.deferredExpanded = !triageRuntime.deferredExpanded;
      renderToday();
      if (triageRuntime.deferredExpanded) {
        requestAnimationFrame(() => {
          document.getElementById('triageDeferredToggleBtn')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
      }
    });

    // Compact Focus Timer chip/popover in Today header
    const fpBtn = container.querySelector('#todayFocusPopoverBtn');
    const fpPop = container.querySelector('#todayFocusPopover');
    const closeFp = () => {
      if (!fpPop || fpPop.classList.contains('hidden')) return;
      fpPop.classList.add('hidden');
      fpBtn?.setAttribute('aria-expanded', 'false');
    };
    fpBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = fpPop.classList.contains('hidden');
      fpPop.classList.toggle('hidden', !willOpen);
      fpBtn.setAttribute('aria-expanded', String(willOpen));
    });
    fpPop?.querySelectorAll('[data-today-fp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mins = Number(btn.dataset.todayFp) || 25;
        closeFp();
        if (window.LifeOS.focus?.start) {
          window.LifeOS.focus.start(mins, '', mins === 10 ? 'Quick Focus' : 'Deep Focus');
        }
      });
    });
    if (window._lifeosOutsideFpHandler) {
      document.removeEventListener('click', window._lifeosOutsideFpHandler);
    }
    const onOutsideFp = (e) => {
      const livePop = document.getElementById('todayFocusPopover');
      const liveBtn = document.getElementById('todayFocusPopoverBtn');
      if (livePop && !livePop.classList.contains('hidden') && !livePop.contains(e.target) && !liveBtn?.contains(e.target)) {
        livePop.classList.add('hidden');
        liveBtn?.setAttribute('aria-expanded', 'false');
      }
    };
    window._lifeosOutsideFpHandler = onOutsideFp;
    document.addEventListener('click', onOutsideFp);

    container.querySelector('#heroSyncPill')?.addEventListener('click', () => {
      if (!isConfigured()) openSettingsModal();
      else syncNow();
    });
    container.querySelector('#heroSyncBtn')?.addEventListener('click', () => syncNow());
    container.querySelector('#heroThemeBtn')?.addEventListener('click', toggleTheme);
    container.querySelector('#closeDayBtn')?.addEventListener('click', () => window.LifeOS.discipline?.openShutdownModal());
    container.querySelectorAll('[data-q1-edit]').forEach((btn) => {
      btn.addEventListener('click', () => window.LifeOS.discipline?.openQ1PickerModal());
    });
    container.querySelectorAll('[data-q1-open]').forEach((btn) => {
      btn.addEventListener('click', () => window.LifeOS.mandala?.openMandalaDrawer(btn.dataset.q1Open));
    });
    container.querySelector('#todayAddTaskModalBtn')?.addEventListener('click', () => openTaskModal(null, { dueDate: today }));
    container.querySelector('#todayAddHabitBtn')?.addEventListener('click', () => openHabitModal());
    container.querySelector('#todaySyncCalBtn')?.addEventListener('click', () => syncNow({ syncCalendar: true }));
    container.querySelector('#todayEmptyCalBtn')?.addEventListener('click', () => syncNow({ syncCalendar: true }));
    container.querySelector('#todayStartBookBtn')?.addEventListener('click', () => {
      if (window.LifeOS.books?.openBookModal) window.LifeOS.books.openBookModal(null, { status: 'reading' });
      else navigateTo('books');
    });
    container.querySelectorAll('[data-today-edit-book]').forEach((el) => {
      el.addEventListener('click', () => {
        if (window.LifeOS.books?.openBookModal) window.LifeOS.books.openBookModal(el.dataset.todayEditBook);
        else navigateTo('books');
      });
    });
    container.querySelectorAll('[data-today-book-plus10]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const b = state.Books.find((x) => x.id === btn.dataset.todayBookPlus10);
        if (!b) return;
        const tot = Number(b.totalPages) || 0;
        const cur = Number(b.currentPage) || 0;
        const next = tot > 0 ? Math.min(tot, cur + 10) : cur + 10;
        const nextBook = { ...b, currentPage: next };
        upsertRecord('Books', { id: b.id, currentPage: next });
        const creditRes = window.LifeOS.books?.handleBookProgressTransition?.(b.id, nextBook);
        if (tot > 0 && next >= tot) {
          const extraNote = creditRes && creditRes.changed && creditRes.direction === 'inc'
            ? ` • ${creditRes.goal?.title || 'Reading goal'} +${creditRes.delta} (${creditRes.current}/${creditRes.target})`
            : '';
          toast(`Reached page ${tot} of "${b.title}"!${extraNote}`, 'success', 5500, {
            label: 'Mark Finished',
            onClick: () => {
              const finBook = { ...nextBook, status: 'finished', currentPage: tot, finishedDate: toDateStr() };
              upsertRecord('Books', { id: b.id, status: 'finished', currentPage: tot, finishedDate: finBook.finishedDate });
              window.LifeOS.books?.handleBookProgressTransition?.(b.id, finBook);
            },
          });
        }
      });
    });

    container.querySelectorAll('[data-goto]').forEach((btn) => {
      btn.addEventListener('click', () => navigateTo(btn.dataset.goto));
    });

    container.querySelector('#todayQuickTaskForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = container.querySelector('#todayQuickTaskInput');
      const title = input.value.trim();
      if (!title) return;
      quickTaskDraft = '';
      input.value = '';
      upsertRecord('Tasks', {
        id: uid('task'),
        title,
        dueDate: today,
        startTime: '',
        endTime: '',
        priority: 'medium',
        recurrence: 'none',
        subtasksJson: '[]',
        mandalaGoalId: '',
        completed: false,
        completedAt: '',
        deleted: false,
      });
      toast('Task added for today', 'success');
    });

    // Quick mood / energy
    container.querySelectorAll('[data-quick-mood]').forEach((btn) => {
      btn.addEventListener('click', () => saveQuickJournalRating(today, 'mood', Number(btn.dataset.quickMood)));
    });
    container.querySelectorAll('[data-quick-energy]').forEach((btn) => {
      btn.addEventListener('click', () => saveQuickJournalRating(today, 'energy', Number(btn.dataset.quickEnergy)));
    });

    bindTaskRowEvents(container);
    bindHabitControlEvents(container, today);
  }

  function saveQuickJournalRating(dateStr, field, value) {
    const existing = getActive('JournalMeta').find((j) => j.date === dateStr);
    const next = existing
      ? Object.assign({}, existing, { [field]: value })
      : {
          id: `journal_${dateStr}`,
          date: dateStr,
          mood: field === 'mood' ? value : '',
          energy: field === 'energy' ? value : '',
          wins: '',
          gratitude: '',
          reflection: '',
          notes: '',
          tagsJson: '[]',
          photoDriveUrl: '',
          docId: '',
          deleted: false,
        };
    upsertRecord('JournalMeta', next);
    toast(`Today's ${field} logged (${value}/5)`, 'success');
  }

  // --------------------------------------------------------------------------
  // RENDER: TASKS VIEW
  // --------------------------------------------------------------------------
  let taskFilter = 'today'; // today | upcoming | overdue | completed | all
  let taskPriorityFilter = 'all';

  function sortTasks(a, b, todayStr = toDateStr()) {
    if (Boolean(a.completed) !== Boolean(b.completed)) return a.completed ? 1 : -1;
    if (!a.completed && !b.completed) {
      const aMit = Boolean(window.LifeOS.discipline?.isMitPinned(a.id, todayStr));
      const bMit = Boolean(window.LifeOS.discipline?.isMitPinned(b.id, todayStr));
      if (aMit !== bMit) return aMit ? -1 : 1;
    }
    const da = a.dueDate || '9999-99-99';
    const db = b.dueDate || '9999-99-99';
    if (da !== db) return da.localeCompare(db);
    const ta = a.startTime || '99:99';
    const tb = b.startTime || '99:99';
    if (ta !== tb) return ta.localeCompare(tb);
    const pa = PRIORITY_RANK[a.priority] ?? 1;
    const pb = PRIORITY_RANK[b.priority] ?? 1;
    if (pa !== pb) return pa - pb;
    return (a.title || '').localeCompare(b.title || '');
  }

  function renderTaskRowHtml(t, today = toDateStr()) {
    const subtasks = safeJsonArray(t.subtasksJson);
    const doneSub = subtasks.filter((s) => s.completed).length;
    const isExpanded = expandedTaskIds.has(t.id);
    const isOverdue = !t.completed && t.dueDate && t.dueDate < today;
    const isMit = !t.completed && Boolean(window.LifeOS.discipline?.isMitPinned(t.id, today));
    const goal = getMandalaGoalLabel(t.mandalaGoalId);

    const hasMeta = Boolean(t.dueDate || t.startTime || t.priority || (t.recurrence && t.recurrence !== 'none') || subtasks.length > 0 || goal);

    return `
      <div class="task-row task-row-compact${t.completed ? ' completed' : ''}${isMit ? ' mit-pinned' : ''}" data-task-id="${escapeHtml(t.id)}">
        <div class="task-line-top">
          <button type="button" class="check-btn check-btn-compact${t.completed ? ' checked' : ''}" data-toggle-task="${escapeHtml(t.id)}" aria-label="Toggle task completion">
            <span class="check-box" aria-hidden="true">
              ${t.completed ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>' : ''}
            </span>
          </button>
          <div class="task-title-hit" data-edit-task="${escapeHtml(t.id)}">
            <div class="task-title rtl-safe bidi-auto" dir="auto">${escapeHtml(t.title)}</div>
          </div>
          <div class="task-actions task-actions-compact">
            ${!t.completed ? `
              <button type="button" class="icon-btn sm task-action-compact task-mit-btn${isMit ? ' active' : ''}" data-pin-mit="${escapeHtml(t.id)}" aria-label="${isMit ? 'Unpin MIT' : 'Pin as today MIT'}" title="${isMit ? 'Unpin MIT' : 'Pin as today\'s MIT (max 3)'}">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="${isMit ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
              </button>
              <button type="button" class="icon-btn sm task-action-compact task-focus-btn" data-focus-task="${escapeHtml(t.id)}" aria-label="Start focus timer for ${escapeHtml(t.title)}" title="Start 25m focus session">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="6 4 20 12 6 20 6 4"/></svg>
              </button>` : ''}
            ${subtasks.length > 0 ? `
              <button type="button" class="icon-btn sm task-action-compact" data-expand-task="${escapeHtml(t.id)}" aria-label="Toggle subtasks" title="Toggle subtasks">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="transform:rotate(${isExpanded ? 180 : 0}deg);transition:transform 0.14s;"><path d="m6 9 6 6 6-6"/></svg>
              </button>` : ''}
            <button type="button" class="icon-btn sm task-action-compact" data-edit-task="${escapeHtml(t.id)}" aria-label="Edit task" title="Edit task">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>
            </button>
          </div>
        </div>
        ${hasMeta ? `
          <div class="task-line-meta" data-edit-task="${escapeHtml(t.id)}">
            ${t.dueDate ? `<span class="chip chip-compact${isOverdue ? ' overdue' : ''}">${escapeHtml(formatFriendlyDate(t.dueDate))}</span>` : ''}
            ${t.startTime ? `<span class="chip chip-compact time tabular">${escapeHtml(formatTime12(t.startTime))}${t.endTime ? '–' + escapeHtml(formatTime12(t.endTime)) : ''}</span>` : ''}
            ${t.priority ? `<span class="chip chip-compact priority-${escapeHtml(t.priority)}">${escapeHtml(t.priority.charAt(0).toUpperCase() + t.priority.slice(1))}</span>` : ''}
            ${t.recurrence && t.recurrence !== 'none' ? `<span class="chip chip-compact chip-with-icon">${UI_ICONS.repeat}${escapeHtml(t.recurrence)}</span>` : ''}
            ${subtasks.length > 0 ? `<span class="chip chip-compact tabular">${doneSub}/${subtasks.length}</span>` : ''}
            ${goal ? `<span class="chip chip-compact rtl-safe bidi-auto" dir="auto"><span class="chip-dot" style="background:${escapeHtml(goal.color)}"></span>${escapeHtml(goal.title)}</span>` : ''}
          </div>
        ` : ''}
        ${subtasks.length > 0 && isExpanded ? `
          <div class="subtasks-panel">
            ${subtasks.map((st, idx) => `
              <button type="button" class="subtask-row${st.completed ? ' done' : ''}" data-toggle-subtask="${escapeHtml(t.id)}" data-subtask-idx="${idx}">
                <span class="subtask-check${st.completed ? ' checked' : ''}">
                  ${st.completed ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M20 6 9 17l-5-5"/></svg>' : ''}
                </span>
                <span class="rtl-safe bidi-auto" dir="auto">${escapeHtml(st.title)}</span>
              </button>
            `).join('')}
          </div>
        ` : ''}
      </div>
    `;
  }

  function renderTasksView() {
    const container = document.getElementById('view-tasks');
    if (!container) return;

    const today = toDateStr();
    const all = getActive('Tasks');
    let filtered = all.filter((t) => {
      if (taskPriorityFilter !== 'all' && t.priority !== taskPriorityFilter) return false;
      if (taskFilter === 'today') return !t.completed && t.dueDate === today;
      if (taskFilter === 'upcoming') return !t.completed && (!t.dueDate || t.dueDate > today);
      if (taskFilter === 'overdue') return !t.completed && t.dueDate && t.dueDate < today;
      if (taskFilter === 'completed') return Boolean(t.completed);
      return true;
    }).sort(sortTasks);

    const counts = {
      today: all.filter((t) => !t.completed && t.dueDate === today).length,
      upcoming: all.filter((t) => !t.completed && (!t.dueDate || t.dueDate > today)).length,
      overdue: all.filter((t) => !t.completed && t.dueDate && t.dueDate < today).length,
      completed: all.filter((t) => t.completed).length,
      all: all.length,
    };

    container.innerHTML = `
      <div class="view-header">
        <div>
          <h1>Tasks</h1>
          <p class="view-header-sub">Time-blocked priorities, recurring loops &amp; Mandala-linked actions</p>
        </div>
        <div class="view-header-actions">
          <button type="button" class="btn btn-primary" id="newTaskBtn">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 5v14M5 12h14"/></svg>
            New Task
          </button>
        </div>
      </div>

      <div class="card tasks-toolbar-card">
        <form id="tasksQuickAddForm" class="quick-add-bar tasks-quick-add">
          <input id="tasksQuickAddInput" type="text" class="input rtl-safe bidi-auto" dir="auto" placeholder="Add a task… (defaults to Today)" maxlength="200" autocomplete="off" />
          <button type="submit" class="btn btn-primary">Add</button>
        </form>

        <div class="filter-bar tasks-filter-bar">
          <div class="segmented" role="tablist">
            ${['today', 'upcoming', 'overdue', 'completed', 'all'].map((f) => `
              <button type="button" class="seg-btn${taskFilter === f ? ' active' : ''}" data-task-filter="${f}">
                ${escapeHtml(f.charAt(0).toUpperCase() + f.slice(1))} <span class="tabular" style="opacity:0.7;">(${counts[f]})</span>
              </button>
            `).join('')}
          </div>
          <div class="task-toolbar-right" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <button type="button" id="tasksSyncGoogleBtn" class="btn btn-secondary btn-sm" data-gtasks-sync-btn data-status="${escapeHtml(gTasksSyncState.status)}"${gTasksSyncState.inFlight ? ' disabled' : ''}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>
              <span data-gtasks-label>${escapeHtml(gTasksSyncState.status === 'syncing' ? 'Syncing…' : gTasksSyncState.status === 'synced' ? 'Tasks Synced' : gTasksSyncState.status === 'error' ? 'Tasks Error' : 'Sync Google Tasks')}</span>
            </button>
            <select id="taskPrioritySelect" class="select select-compact" style="min-height:40px;padding:0 10px;width:auto;">
              <option value="all"${taskPriorityFilter === 'all' ? ' selected' : ''}>All priorities</option>
              <option value="high"${taskPriorityFilter === 'high' ? ' selected' : ''}>High</option>
              <option value="medium"${taskPriorityFilter === 'medium' ? ' selected' : ''}>Medium</option>
              <option value="low"${taskPriorityFilter === 'low' ? ' selected' : ''}>Low</option>
            </select>
          </div>
        </div>

        <div class="task-list tasks-list-compact">
          ${filtered.length > 0
            ? filtered.map((t) => renderTaskRowHtml(t, today)).join('')
            : `<div class="empty-state">
                <div class="empty-state-icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 11 3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg></div>
                <h3>No tasks in "${escapeHtml(taskFilter)}"</h3>
                <p>Add a task above or switch filters to see the rest of your backlog.</p>
                <button type="button" class="btn btn-secondary btn-sm" id="emptyNewTaskBtn">Create Task</button>
              </div>`}
        </div>
      </div>
    `;

    container.querySelector('#tasksSyncGoogleBtn')?.addEventListener('click', () => syncGoogleTasks());
    container.querySelector('#newTaskBtn')?.addEventListener('click', () => openTaskModal(null, { dueDate: taskFilter === 'upcoming' ? addDays(today, 1) : today }));
    container.querySelector('#emptyNewTaskBtn')?.addEventListener('click', () => openTaskModal(null, { dueDate: today }));

    container.querySelector('#tasksQuickAddForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = container.querySelector('#tasksQuickAddInput');
      const title = input.value.trim();
      if (!title) return;
      quickTaskDraft = '';
      input.value = '';
      upsertRecord('Tasks', {
        id: uid('task'),
        title,
        dueDate: taskFilter === 'upcoming' ? addDays(today, 1) : today,
        startTime: '',
        endTime: '',
        priority: taskPriorityFilter === 'all' ? 'medium' : taskPriorityFilter,
        recurrence: 'none',
        subtasksJson: '[]',
        mandalaGoalId: '',
        completed: false,
        completedAt: '',
        deleted: false,
      });
      toast('Task added', 'success');
    });

    container.querySelectorAll('[data-task-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        taskFilter = btn.dataset.taskFilter;
        renderTasksView();
      });
    });

    container.querySelector('#taskPrioritySelect')?.addEventListener('change', (e) => {
      taskPriorityFilter = e.target.value;
      renderTasksView();
    });

    bindTaskRowEvents(container);
  }

  function bindTaskRowEvents(container) {
    container.querySelectorAll('[data-pin-mit]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        window.LifeOS.discipline?.toggleMitPin(btn.dataset.pinMit, toDateStr());
      });
    });

    container.querySelectorAll('[data-toggle-task]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const taskId = btn.dataset.toggleTask;
        const prev = state.Tasks.find((t) => t.id === taskId);
        const wasDone = Boolean(prev && prev.completed);
        toggleTaskComplete(taskId);
        if (!wasDone) {
          const fresh = Array.from(container.querySelectorAll('[data-toggle-task]'))
            .find((el) => el.dataset.toggleTask === taskId);
          if (fresh) window.LifeOSCompletionFX?.trigger(fresh, 'task');
          else window.LifeOSCompletionFX?.play('task');
        }
      });
    });

    container.querySelectorAll('[data-expand-task]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.dataset.expandTask;
        if (expandedTaskIds.has(id)) expandedTaskIds.delete(id);
        else expandedTaskIds.add(id);
        renderCurrentView();
      });
    });

    container.querySelectorAll('[data-edit-task]').forEach((el) => {
      el.addEventListener('click', () => openTaskModal(el.dataset.editTask));
    });

    container.querySelectorAll('[data-toggle-subtask]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.dataset.toggleSubtask;
        const idx = Number(btn.dataset.subtaskIdx);
        const task = state.Tasks.find((t) => t.id === id);
        if (!task) return;
        const subtasks = safeJsonArray(task.subtasksJson);
        if (!subtasks[idx]) return;
        subtasks[idx].completed = !subtasks[idx].completed;
        upsertRecord('Tasks', { id: task.id, subtasksJson: JSON.stringify(subtasks) });
      });
    });
  }

  function toggleTaskComplete(id) {
    const task = state.Tasks.find((t) => t.id === id);
    if (!task) return;
    const nextDone = !task.completed;
    upsertRecord('Tasks', {
      id: task.id,
      completed: nextDone,
      completedAt: nextDone ? nowIso() : '',
    });

    // Spawn next recurring occurrence when marking a recurring task complete
    if (nextDone && task.recurrence && task.recurrence !== 'none') {
      const baseDate = task.dueDate || toDateStr();
      let nextDate = baseDate;
      if (task.recurrence === 'daily') nextDate = addDays(baseDate, 1);
      else if (task.recurrence === 'weekly') nextDate = addDays(baseDate, 7);
      else if (task.recurrence === 'monthly') nextDate = addMonths(baseDate, 1);

      const resetSubtasks = safeJsonArray(task.subtasksJson).map((s) => ({
        title: s.title,
        completed: false,
      }));
      upsertRecord('Tasks', {
        id: uid('task'),
        title: task.title,
        dueDate: nextDate,
        startTime: task.startTime || '',
        endTime: task.endTime || '',
        priority: task.priority || 'medium',
        recurrence: task.recurrence,
        subtasksJson: JSON.stringify(resetSubtasks),
        mandalaGoalId: task.mandalaGoalId || '',
        completed: false,
        completedAt: '',
        deleted: false,
      });
      toast(`Completed! Next occurrence scheduled for ${formatFriendlyDate(nextDate)}.`, 'success');
    }
  }

  // --------------------------------------------------------------------------
  // RENDER: HABITS VIEW (With flexible schedules & 30-day heatmap)
  // --------------------------------------------------------------------------
  function renderHabitMiniCardHtml(h, today) {
    const log = getHabitLog(h.id, today);
    const isNumeric = h.type === 'numeric';
    const target = Number(h.targetValue) || 1;
    const val = log ? Number(log.value) || 0 : 0;
    const done = Boolean(log && log.completed);
    const pct = isNumeric ? Math.min(100, Math.round((val / target) * 100)) : (done ? 100 : 0);
    const streak = computeHabitStreak(h, today);
    const isNmt = Boolean(window.LifeOS.discipline?.isNeverMissTwice(h, today));
    const color = safeColor(h.color, '#0f766e');
    const unit = h.unit ? ` ${escapeHtml(h.unit)}` : '';

    return `
      <div class="habit-mini-card habit-mini-v64${done ? ' completed' : ''}${isNmt ? ' nmt-alert' : ''}" style="--habit-color:${escapeHtml(color)}">
        <div class="hm-row">
          <div class="hm-info" data-edit-habit="${escapeHtml(h.id)}">
            <div class="hm-title-line">
              <span class="hb-color-dot" style="background:${escapeHtml(color)}" aria-hidden="true"></span>
              <span class="habit-name rtl-safe bidi-auto" dir="auto">${escapeHtml(h.title)}</span>
            </div>
            <div class="hm-meta tabular">
              <span>${isNumeric ? `${val}/${target}${unit}` : (done ? 'Done' : 'Check-in')}</span>
              <span class="hb-sep" aria-hidden="true">·</span>
              <span>${streak}d</span>
              ${isNmt ? `<span class="hb-sep" aria-hidden="true">·</span><span class="hb-nmt-text">NMT</span>` : ''}
            </div>
          </div>
          <div class="hm-control">
            ${isNumeric ? `
              <div class="hb-inline-stepper">
                <button type="button" class="stepper-btn hb-step-btn" data-habit-dec="${escapeHtml(h.id)}" aria-label="Decrease ${escapeHtml(h.title)}">−</button>
                <span class="hm-step-val tabular">${val}</span>
                <button type="button" class="stepper-btn hb-step-btn" data-habit-inc="${escapeHtml(h.id)}" aria-label="Increase ${escapeHtml(h.title)}">+</button>
              </div>
            ` : `
              <button type="button" class="habit-toggle-btn hb-toggle-inline${done ? ' done' : ''}" data-habit-toggle="${escapeHtml(h.id)}">
                ${done ? `${UI_ICONS.check}<span>Done</span>` : '<span>Done?</span>'}
              </button>
            `}
          </div>
        </div>
        ${isNumeric ? `<div class="habit-progress-bar habit-progress-compact"><div class="habit-progress-fill" style="width:${pct}%"></div></div>` : ''}
      </div>
    `;
  }

  function renderHabitFullCardHtml(h, today) {
    const log = getHabitLog(h.id, today);
    const isNumeric = h.type === 'numeric';
    const target = Number(h.targetValue) || 1;
    const val = log ? Number(log.value) || 0 : 0;
    const done = Boolean(log && log.completed);
    const pct = isNumeric ? Math.min(100, Math.round((val / target) * 100)) : (done ? 100 : 0);
    const streak = computeHabitStreak(h, today);
    const isNmt = Boolean(window.LifeOS.discipline?.isNeverMissTwice(h, today));
    const color = safeColor(h.color, '#0f766e');
    const unit = h.unit ? ` ${escapeHtml(h.unit)}` : '';
    const sched = getHabitScheduleDays(h);
    const goal = getMandalaGoalLabel(h.mandalaGoalId);

    // 30-day mini heatmap (oldest -> today)
    let cellsHtml = '';
    let completedLast30 = 0;
    let scheduledLast30 = 0;
    for (let i = 29; i >= 0; i--) {
      const ds = addDays(today, -i);
      const isSched = sched.includes(parseLocalDate(ds).getDay());
      const l = getHabitLog(h.id, ds);
      const isDone = Boolean(l && l.completed);
      const isPartial = isNumeric && l && Number(l.value) > 0 && !isDone;
      if (isSched) {
        scheduledLast30++;
        if (isDone) completedLast30++;
      }
      const cls = ['heatmap-cell'];
      if (!isSched && !isDone) cls.push('rest');
      else if (isDone) cls.push('done');
      else if (isPartial) cls.push('partial');
      if (i === 0) cls.push('today');
      cellsHtml += `<div class="${cls.join(' ')}" title="${escapeHtml(ds)}${isDone ? ' • Done' : (isSched ? ' • Missed' : ' • Rest day')}"></div>`;
    }
    const consistencyPct = scheduledLast30 > 0 ? Math.round((completedLast30 / scheduledLast30) * 100) : 0;
    const isTodayScheduled = sched.includes(parseLocalDate(today).getDay());

    return `
      <div class="card habit-full-card" style="--habit-color:${escapeHtml(color)}">
        <div class="habit-card-top">
          <div style="min-width:0;">
            <div class="habit-name rtl-safe" dir="auto" style="font-size:16px;">${escapeHtml(h.title)}</div>
            <div class="habit-target tabular">
              ${isNumeric ? `${target}${unit} / scheduled day` : 'Boolean check-in'}
              ${!isTodayScheduled ? ' • <span style="color:var(--accent-text);font-weight:600;">Rest day today</span>' : ''}
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end;">
            ${isNmt ? `<span class="nmt-badge">Don't miss twice</span>` : ''}
            <span class="streak-badge tabular">${UI_ICONS.flame} ${streak}d</span>
            <button type="button" class="icon-btn sm" data-edit-habit="${escapeHtml(h.id)}" aria-label="Edit habit">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>
            </button>
          </div>
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
          <div class="habit-days-pills">
            ${WEEKDAY_ORDER.map((d) => `<span class="day-pill${sched.includes(d) ? ' on' : ''}">${WEEKDAY_SHORT[d]}</span>`).join('')}
          </div>
          ${goal ? `<span class="chip"><span class="chip-dot" style="background:${escapeHtml(goal.color)}"></span>${escapeHtml(goal.title)}</span>` : ''}
        </div>

        ${isNumeric ? `
          <div class="stepper-row">
            <button type="button" class="stepper-btn" data-habit-dec="${escapeHtml(h.id)}">−</button>
            <span class="stepper-val tabular">${val} / ${target}${unit}</span>
            <button type="button" class="stepper-btn" data-habit-inc="${escapeHtml(h.id)}">+</button>
          </div>
          <div class="habit-progress-bar"><div class="habit-progress-fill" style="width:${pct}%"></div></div>
        ` : `
          <button type="button" class="habit-toggle-btn${done ? ' done' : ''}" data-habit-toggle="${escapeHtml(h.id)}">
            ${done
              ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M20 6 9 17l-5-5"/></svg> Completed Today'
              : (isTodayScheduled ? 'Mark Completed Today' : 'Log Bonus Today')}
          </button>
        `}

        <div>
          <div class="heatmap-label">
            <span>Last 30 Days</span>
            <span class="tabular">${consistencyPct}% (${completedLast30}/${scheduledLast30})</span>
          </div>
          <div class="heatmap-grid">${cellsHtml}</div>
        </div>
      </div>
    `;
  }

  function renderHabitsView() {
    const container = document.getElementById('view-habits');
    if (!container) return;

    const today = toDateStr();
    const habits = getActive('Habits');
    const scheduledToday = habits.filter((h) => isHabitScheduledOn(h, today));
    const doneToday = scheduledToday.filter((h) => Boolean(getHabitLog(h.id, today)?.completed)).length;
    const streaks = habits.map((h) => computeHabitStreak(h, today));
    const bestStreak = streaks.length > 0 ? Math.max(...streaks) : 0;
    const nmtCount = habits.filter((h) => Boolean(window.LifeOS.discipline?.isNeverMissTwice(h, today))).length;

    container.innerHTML = `
      <div class="view-header">
        <div>
          <h1>Habits</h1>
          <p class="view-header-sub">Flexible weekly schedules, numeric targets &amp; 30-day consistency heatmaps</p>
        </div>
        <div class="view-header-actions">
          <button type="button" class="btn btn-primary" id="newHabitBtn">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 5v14M5 12h14"/></svg>
            New Habit
          </button>
        </div>
      </div>

      ${habits.length > 0 ? `
        <div class="habits-streak-strip" aria-label="Habit streak summary">
          <div class="hs-stat">
            <span class="hs-label">Today</span>
            <span class="hs-val tabular">${doneToday}/${scheduledToday.length}</span>
          </div>
          <div class="hs-stat">
            <span class="hs-label">Best Active Streak</span>
            <span class="hs-val tabular">${UI_ICONS.flame} ${bestStreak}d</span>
          </div>
          <div class="hs-stat">
            <span class="hs-label">Rest Days Protected</span>
            <span class="hs-val tabular">${Math.max(0, habits.length - scheduledToday.length)}</span>
          </div>
          <div class="hs-stat${nmtCount > 0 ? ' hs-warn' : ''}">
            <span class="hs-label">Don't Miss Twice</span>
            <span class="hs-val tabular">${nmtCount}</span>
          </div>
        </div>
      ` : ''}

      ${habits.length > 0
        ? `<div class="habits-full-grid">${habits.map((h) => renderHabitFullCardHtml(h, today)).join('')}</div>`
        : `<div class="card empty-state" style="padding:48px 24px;">
            <div class="empty-state-icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg></div>
            <h3>No habits tracked yet</h3>
            <p>Create boolean check-ins or numeric targets (e.g., 8 glasses, 45 mins) with custom rest days that protect your streak.</p>
            <button type="button" class="btn btn-primary" id="emptyNewHabitBtn">Create First Habit</button>
          </div>`}
    `;

    container.querySelector('#newHabitBtn')?.addEventListener('click', () => openHabitModal());
    container.querySelector('#emptyNewHabitBtn')?.addEventListener('click', () => openHabitModal());
    bindHabitControlEvents(container, today);
  }

  function bindHabitControlEvents(container, today) {
    container.querySelectorAll('[data-habit-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const habitId = btn.dataset.habitToggle;
        const habit = state.Habits.find((h) => h.id === habitId);
        if (!habit) return;
        const log = getHabitLog(habit.id, today);
        const wasDone = Boolean(log && log.completed);
        setHabitLog(habit, today, !wasDone);
        if (!wasDone) {
          const fresh = Array.from(container.querySelectorAll('[data-habit-toggle]'))
            .find((el) => el.dataset.habitToggle === habitId);
          if (fresh) window.LifeOSCompletionFX?.trigger(fresh, 'habit');
          else window.LifeOSCompletionFX?.play('habit');
        }
      });
    });

    container.querySelectorAll('[data-habit-inc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const habitId = btn.dataset.habitInc;
        const habit = state.Habits.find((h) => h.id === habitId);
        if (!habit) return;
        const log = getHabitLog(habit.id, today);
        const wasDone = Boolean(log && log.completed);
        const cur = log ? Number(log.value) || 0 : 0;
        const target = Number(habit.targetValue) || 1;
        const step = target < 3 ? 0.5 : 1;
        const nextVal = Math.round((cur + step) * 100) / 100;
        setHabitLog(habit, today, nextVal);
        if (!wasDone && nextVal >= target) {
          const fresh = Array.from(container.querySelectorAll('[data-habit-inc]'))
            .find((el) => el.dataset.habitInc === habitId);
          if (fresh) window.LifeOSCompletionFX?.trigger(fresh, 'habit');
          else window.LifeOSCompletionFX?.play('habit');
        }
      });
    });

    container.querySelectorAll('[data-habit-dec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const habit = state.Habits.find((h) => h.id === btn.dataset.habitDec);
        if (!habit) return;
        const log = getHabitLog(habit.id, today);
        const cur = log ? Number(log.value) || 0 : 0;
        const step = Number(habit.targetValue) < 3 ? 0.5 : 1;
        setHabitLog(habit, today, Math.max(0, Math.round((cur - step) * 100) / 100));
      });
    });

    container.querySelectorAll('[data-edit-habit]').forEach((el) => {
      el.addEventListener('click', () => openHabitModal(el.dataset.editHabit));
    });
  }

  // --------------------------------------------------------------------------
  // PLACEHOLDER VIEWS (Replaced cleanly in Phases 3 & 4)
  // --------------------------------------------------------------------------
  function renderPhaseStub(sectionId, title, subtitle, phaseLabel) {
    const el = document.getElementById(sectionId);
    if (!el) return;
    el.innerHTML = `
      <div class="card phase-preview-card">
        <div class="empty-state-icon" style="width:52px;height:52px;margin-bottom:16px;">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>
        </div>
        <span class="chip" style="background:var(--accent-soft);color:var(--accent-text);border:none;margin-bottom:12px;">${escapeHtml(phaseLabel)}</span>
        <h2 style="font-size:22px;font-weight:800;margin-bottom:8px;">${escapeHtml(title)}</h2>
        <p style="color:var(--text-muted);font-size:14px;max-width:420px;margin:0 auto 20px;">${escapeHtml(subtitle)}</p>
        <button type="button" class="btn btn-secondary" data-back-today>← Back to Today</button>
      </div>
    `;
    el.querySelector('[data-back-today]')?.addEventListener('click', () => navigateTo('today'));
  }

  // --------------------------------------------------------------------------
  // MODALS: SETTINGS, TASK, HABIT
  // --------------------------------------------------------------------------
  let lastFocusedBeforeModal = null;
  const FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function getFocusableIn(container) {
    if (!container) return [];
    return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter((el) => {
      if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return false;
      return !el.classList.contains('sr-only');
    });
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    if (el.classList.contains('hidden')) {
      lastFocusedBeforeModal = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    el.classList.remove('hidden');
    requestAnimationFrame(() => {
      const target = el.querySelector('[autofocus]') || getFocusableIn(el)[0];
      if (target && typeof target.focus === 'function') {
        target.focus({ preventScroll: true });
      }
    });
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add('hidden');
    const anyOpen = document.querySelector('.modal-backdrop:not(.hidden)');
    if (!anyOpen && lastFocusedBeforeModal && document.contains(lastFocusedBeforeModal)) {
      const toFocus = lastFocusedBeforeModal;
      lastFocusedBeforeModal = null;
      requestAnimationFrame(() => {
        if (typeof toFocus.focus === 'function') toFocus.focus({ preventScroll: true });
      });
    }
  }

  function openSettingsModal() {
    document.getElementById('settingApiUrl').value = config.apiUrl;
    document.getElementById('settingSecretKey').value = config.secretKey;
    const soundEl = document.getElementById('settingSoundEnabled');
    if (soundEl) {
      soundEl.checked = window.LifeOSCompletionFX ? window.LifeOSCompletionFX.isEnabled() : true;
    }
    document.getElementById('settingsTestStatus').className = 'hidden';
    updateSyncIndicators();
    openModal('settingsModal');
  }

  // Task Modal State
  let draftSubtasks = [];

  function renderSubtaskBuilder() {
    const list = document.getElementById('subtaskBuilderList');
    if (!list) return;
    list.innerHTML = draftSubtasks.map((st, idx) => `
      <div class="subtask-builder-item">
        <span>${escapeHtml(st.title)}</span>
        <button type="button" class="icon-btn sm" data-remove-subtask="${idx}" aria-label="Remove subtask">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </div>
    `).join('');
    list.querySelectorAll('[data-remove-subtask]').forEach((btn) => {
      btn.addEventListener('click', () => {
        draftSubtasks.splice(Number(btn.dataset.removeSubtask), 1);
        renderSubtaskBuilder();
      });
    });
  }

  function openTaskModal(taskId = null, defaults = {}) {
    const existing = taskId ? state.Tasks.find((t) => t.id === taskId) : null;
    document.getElementById('taskModalTitle').textContent = existing ? 'Edit Task' : 'New Task';
    document.getElementById('taskId').value = existing ? existing.id : '';
    document.getElementById('taskTitle').value = existing ? existing.title : (defaults.title || '');
    document.getElementById('taskDueDate').value = existing ? (existing.dueDate || '') : (defaults.dueDate || toDateStr());
    document.getElementById('taskStartTime').value = existing ? (existing.startTime || '') : (defaults.startTime || '');
    document.getElementById('taskEndTime').value = existing ? (existing.endTime || '') : (defaults.endTime || '');
    document.getElementById('taskPriority').value = existing ? (existing.priority || 'medium') : (defaults.priority || 'medium');
    document.getElementById('taskRecurrence').value = existing ? (existing.recurrence || 'none') : (defaults.recurrence || 'none');
    populateMandalaSelect(
      document.getElementById('taskMandalaGoal'),
      existing ? (existing.mandalaGoalId || '') : (defaults.mandalaGoalId || '')
    );
    draftSubtasks = existing ? safeJsonArray(existing.subtasksJson).map((s) => ({ title: s.title, completed: Boolean(s.completed) })) : [];
    renderSubtaskBuilder();
    document.getElementById('newSubtaskInput').value = '';
    document.getElementById('deleteTaskBtn').classList.toggle('hidden', !existing);
    openModal('taskModal');
    setTimeout(() => document.getElementById('taskTitle').focus(), 60);
  }

  // Habit Modal State
  let draftHabitColor = HABIT_COLORS[0];

  function renderHabitColorPicker() {
    const row = document.getElementById('habitColorPicker');
    if (!row) return;
    row.innerHTML = HABIT_COLORS.map((hex) => `
      <button type="button" class="swatch-btn${draftHabitColor === hex ? ' selected' : ''}" data-swatch="${hex}" style="background:${hex}" aria-label="Color ${hex}"></button>
    `).join('');
    row.querySelectorAll('[data-swatch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        draftHabitColor = btn.dataset.swatch;
        renderHabitColorPicker();
      });
    });
  }

  function openHabitModal(habitId = null, defaults = {}) {
    const existing = habitId ? state.Habits.find((h) => h.id === habitId) : null;
    document.getElementById('habitModalTitle').textContent = existing ? 'Edit Habit' : 'New Habit';
    document.getElementById('habitId').value = existing ? existing.id : '';
    document.getElementById('habitTitle').value = existing ? existing.title : (defaults.title || '');
    const type = existing ? (existing.type || 'boolean') : (defaults.type || 'boolean');
    document.getElementById('habitType').value = type;
    document.getElementById('habitNumericFields').classList.toggle('hidden', type !== 'numeric');
    document.getElementById('habitTargetValue').value = existing ? (existing.targetValue || 1) : (defaults.targetValue || 8);
    document.getElementById('habitUnit').value = existing ? (existing.unit || '') : (defaults.unit || '');
    populateMandalaSelect(
      document.getElementById('habitMandalaGoal'),
      existing ? (existing.mandalaGoalId || '') : (defaults.mandalaGoalId || '')
    );

    const sched = existing ? getHabitScheduleDays(existing) : [0, 1, 2, 3, 4, 5, 6];
    document.querySelectorAll('#habitWeekdayPicker .weekday-btn').forEach((btn) => {
      btn.classList.toggle('selected', sched.includes(Number(btn.dataset.day)));
    });

    draftHabitColor = existing ? safeColor(existing.color, HABIT_COLORS[0]) : (defaults.color || HABIT_COLORS[0]);
    renderHabitColorPicker();
    document.getElementById('deleteHabitBtn').classList.toggle('hidden', !existing);
    openModal('habitModal');
    setTimeout(() => document.getElementById('habitTitle').focus(), 60);
  }

  // --------------------------------------------------------------------------
  // GLOBAL EVENT BINDINGS & INIT
  // --------------------------------------------------------------------------
  function bindGlobalListeners() {
    // Sidebar collapse
    const sidebar = document.getElementById('sidebar');
    if (localStorage.getItem(STORAGE_KEYS.SIDEBAR) === 'collapsed') {
      sidebar?.classList.add('collapsed');
    }
    document.getElementById('sidebarCollapseBtn')?.addEventListener('click', () => {
      sidebar.classList.toggle('collapsed');
      localStorage.setItem(STORAGE_KEYS.SIDEBAR, sidebar.classList.contains('collapsed') ? 'collapsed' : 'expanded');
    });

    // Navigation buttons
    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        navigateTo(btn.dataset.view);
        if (btn.hasAttribute('data-close-sheet')) closeModal('mobileMoreSheet');
      });
    });

    // Mobile More sheet
    document.getElementById('mobileMoreBtn')?.addEventListener('click', () => openModal('mobileMoreSheet'));
    document.getElementById('sheetSyncBtn')?.addEventListener('click', () => {
      closeModal('mobileMoreSheet');
      syncNow();
    });
    document.getElementById('sheetSettingsBtn')?.addEventListener('click', () => {
      closeModal('mobileMoreSheet');
      openSettingsModal();
    });

    // Theme toggles (cycle + 3-way segmented controls)
    document.getElementById('sidebarThemeBtn')?.addEventListener('click', toggleTheme);
    document.getElementById('mobileThemeBtn')?.addEventListener('click', toggleTheme);
    document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const choice = btn.getAttribute('data-theme-choice');
        if (choice) setTheme(choice);
      });
    });

    // Settings triggers
    document.getElementById('sidebarSettingsBtn')?.addEventListener('click', openSettingsModal);
    document.getElementById('mobileSettingsBtn')?.addEventListener('click', openSettingsModal);

    // Sync triggers
    document.getElementById('sidebarSyncBtn')?.addEventListener('click', () => syncNow());
    document.querySelectorAll('.mobile-topbar [data-sync-pill]').forEach((pill) => {
      pill.addEventListener('click', () => {
        if (!isConfigured()) openSettingsModal();
        else syncNow();
      });
    });

    // Close modals via button or backdrop click
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop && backdrop.id) closeModal(backdrop.id);
      });
    });
    document.addEventListener('keydown', (e) => {
      const openModals = Array.from(document.querySelectorAll('.modal-backdrop:not(.hidden)'));
      if (openModals.length === 0) return;
      const topModal = openModals[openModals.length - 1];

      if (e.key === 'Escape') {
        if (topModal.id) closeModal(topModal.id);
        else topModal.classList.add('hidden');
        return;
      }

      if (e.key === 'Tab') {
        const focusables = getFocusableIn(topModal);
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !topModal.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !topModal.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    });

    // Settings Form
    document.getElementById('settingsForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const apiUrl = document.getElementById('settingApiUrl').value.trim();
      const secretKey = document.getElementById('settingSecretKey').value;
      if (apiUrl && !/^https:\/\/script\.google\.com\//.test(apiUrl)) {
        showSettingsBanner(document.getElementById('settingsTestStatus'), 'warning', 'URL should start with https://script.google.com/ — saved anyway.');
      }
      saveConfig({ apiUrl, secretKey });
      refreshInitialSyncStatus();
      closeModal('settingsModal');
      if (isConfigured()) {
        toast('Settings saved — syncing workspace…', 'success');
        await syncNow({ syncCalendar: true });
      } else {
        toast('Running in offline-only mode until connected.');
      }
    });

    document.getElementById('settingSoundEnabled')?.addEventListener('change', (e) => {
      const enabled = Boolean(e.target.checked);
      window.LifeOSCompletionFX?.setEnabled(enabled);
      if (enabled) window.LifeOSCompletionFX?.play('task');
      toast(enabled ? 'Completion sound enabled' : 'Completion sound muted', 'default', 2000);
    });

    document.getElementById('testConnectionBtn')?.addEventListener('click', testConnection);
    document.getElementById('settingsSyncNowBtn')?.addEventListener('click', () => syncNow());
    document.getElementById('settingsSyncCalBtn')?.addEventListener('click', () => syncNow({ syncCalendar: true }));
    document.getElementById('settingsSyncGTasksBtn')?.addEventListener('click', () => syncGoogleTasks());

    document.getElementById('exportDataBtn')?.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `2027-life-os-backup-${toDateStr()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast('Backup JSON downloaded', 'success');
    });

    document.getElementById('importDataBtn')?.addEventListener('click', () => {
      document.getElementById('importDataFile')?.click();
    });

    document.getElementById('importDataFile')?.addEventListener('change', async (e) => {
      const input = e.target;
      const file = input.files && input.files[0];
      if (!file) return;

      try {
        const text = await file.text();
        let parsed;
        try {
          parsed = JSON.parse(text);
        } catch {
          throw new Error('Invalid JSON file.');
        }

        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('Backup must be a JSON object.');
        }

        const validTables = TABLES.filter((t) => Array.isArray(parsed[t]));
        if (validTables.length === 0) {
          throw new Error('No valid Life OS tables found in this backup.');
        }

        let restoredCount = 0;

        validTables.forEach((table) => {
          const pk = TABLE_PK[table];
          const map = new Map();
          (Array.isArray(state[table]) ? state[table] : []).forEach((rec) => {
            if (rec && rec[pk]) map.set(rec[pk], rec);
          });

          parsed[table].forEach((inc) => {
            if (!inc || typeof inc !== 'object' || !inc[pk]) return;
            const copy = Object.assign({}, inc);
            const local = map.get(copy[pk]);
            if (!local) {
              if (!copy.updatedAt) copy.updatedAt = nowIso();
              map.set(copy[pk], copy);
              markDirty(table, copy[pk]);
              restoredCount++;
            } else {
              const incMs = parseMs(copy.updatedAt);
              const locMs = parseMs(local.updatedAt);
              if (incMs > locMs) {
                map.set(copy[pk], copy);
                markDirty(table, copy[pk]);
                restoredCount++;
              } else if (incMs === locMs) {
                let enriched = false;
                if (table === 'JournalMeta' && copy.docId && !local.docId) {
                  local.docId = copy.docId;
                  enriched = true;
                }
                if (table === 'CalendarEvents' && copy.googleEventId && !local.googleEventId) {
                  local.googleEventId = copy.googleEventId;
                  enriched = true;
                }
                if (enriched) {
                  markDirty(table, copy[pk]);
                  restoredCount++;
                }
              }
            }
          });

          state[table] = Array.from(map.values());
        });

        persistState();
        emitChange();
        scheduleBackgroundSync();

        if (restoredCount === 0) {
          toast('Backup checked — no newer records to restore', 'default');
        } else {
          const suffix = isConfigured() && navigator.onLine ? ' — syncing…' : ' (saved locally)';
          toast(`Restored ${restoredCount} record${restoredCount === 1 ? '' : 's'} from backup${suffix}`, 'success', 4200);
        }
      } catch (err) {
        toast(`Import failed: ${err.message || 'Invalid backup file.'}`, 'error', 4800);
      } finally {
        input.value = '';
      }
    });

    document.getElementById('resetLocalBtn')?.addEventListener('click', () => {
      if (!confirm('Clear local cache on this device? Your Google Sheets data will remain safe and re-sync when connected.')) return;
      state = createEmptyState();
      persistState();
      emitChange();
      toast('Local cache cleared', 'success');
      if (isConfigured() && navigator.onLine) syncNow();
    });

    // Task Form
    document.getElementById('addSubtaskBtn')?.addEventListener('click', () => {
      const input = document.getElementById('newSubtaskInput');
      const title = input.value.trim();
      if (!title) return;
      draftSubtasks.push({ title, completed: false });
      input.value = '';
      renderSubtaskBuilder();
    });
    document.getElementById('newSubtaskInput')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        document.getElementById('addSubtaskBtn').click();
      }
    });

    document.getElementById('taskForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('taskId').value || uid('task');
      const title = document.getElementById('taskTitle').value.trim();
      if (!title) return;
      const existing = state.Tasks.find((t) => t.id === id);

      // Include any typed-but-unclicked subtask
      const pendingSub = document.getElementById('newSubtaskInput').value.trim();
      if (pendingSub) draftSubtasks.push({ title: pendingSub, completed: false });

      upsertRecord('Tasks', {
        id,
        title,
        dueDate: document.getElementById('taskDueDate').value,
        startTime: document.getElementById('taskStartTime').value,
        endTime: document.getElementById('taskEndTime').value,
        priority: document.getElementById('taskPriority').value,
        recurrence: document.getElementById('taskRecurrence').value,
        subtasksJson: JSON.stringify(draftSubtasks),
        mandalaGoalId: document.getElementById('taskMandalaGoal').value,
        completed: existing ? Boolean(existing.completed) : false,
        completedAt: existing ? (existing.completedAt || '') : '',
        deleted: false,
      });
      closeModal('taskModal');
      toast(existing ? 'Task updated' : 'Task created', 'success');
    });

    document.getElementById('deleteTaskBtn')?.addEventListener('click', () => {
      const id = document.getElementById('taskId').value;
      if (!id) return;
      softDeleteWithUndo('Tasks', id, 'Task deleted');
      closeModal('taskModal');
    });

    // Habit Form
    document.getElementById('habitType')?.addEventListener('change', (e) => {
      document.getElementById('habitNumericFields').classList.toggle('hidden', e.target.value !== 'numeric');
    });

    document.querySelectorAll('#habitWeekdayPicker .weekday-btn').forEach((btn) => {
      btn.addEventListener('click', () => btn.classList.toggle('selected'));
    });

    document.getElementById('habitForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('habitId').value || uid('habit');
      const title = document.getElementById('habitTitle').value.trim();
      if (!title) return;
      const type = document.getElementById('habitType').value;
      const selectedDays = Array.from(document.querySelectorAll('#habitWeekdayPicker .weekday-btn.selected'))
        .map((b) => Number(b.dataset.day));
      if (selectedDays.length === 0) {
        toast('Select at least one scheduled day.', 'error');
        return;
      }
      const existing = state.Habits.find((h) => h.id === id);
      upsertRecord('Habits', {
        id,
        title,
        type,
        targetValue: type === 'numeric' ? Math.max(0.5, Number(document.getElementById('habitTargetValue').value) || 1) : 1,
        unit: type === 'numeric' ? document.getElementById('habitUnit').value.trim() : '',
        scheduleDaysJson: JSON.stringify(selectedDays),
        mandalaGoalId: document.getElementById('habitMandalaGoal').value,
        color: draftHabitColor,
        deleted: false,
      });
      closeModal('habitModal');
      toast(existing ? 'Habit updated' : 'Habit created', 'success');
    });

    document.getElementById('deleteHabitBtn')?.addEventListener('click', () => {
      const id = document.getElementById('habitId').value;
      if (!id) return;
      softDeleteWithUndo('Habits', id, 'Habit deleted');
      closeModal('habitModal');
    });

    // Online / Offline / Focus auto-sync hooks
    window.addEventListener('online', () => {
      refreshInitialSyncStatus();
      if (isConfigured()) syncNow({ silent: true });
    });
    window.addEventListener('offline', () => {
      setSyncStatus('offline');
    });
    window.addEventListener('hashchange', () => {
      handleHashRoute(location.hash);
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        drainWidgetActions();
        if (isConfigured() && navigator.onLine) {
          if (Date.now() - syncState.lastFocusPullMs > 45000) {
            syncState.lastFocusPullMs = Date.now();
            syncNow({ silent: true });
          } else {
            syncGoogleTasks({ silent: true, minIntervalMs: 60000 });
          }
        }
      }
    });
    window.addEventListener('focus', () => {
      drainWidgetActions();
    });
  }

  // --------------------------------------------------------------------------
  // SERVICE WORKER REGISTRATION & UPDATE TOAST
  // --------------------------------------------------------------------------
  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    let refreshing = false;

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });

    navigator.serviceWorker.register('./sw.js').then((reg) => {
      const showUpdateBanner = (worker) => {
        const banner = document.getElementById('swUpdateBanner');
        if (!banner) return;
        banner.classList.remove('hidden');
        document.getElementById('swReloadBtn').onclick = () => {
          worker.postMessage({ type: 'SKIP_WAITING' });
        };
        document.getElementById('swDismissBtn').onclick = () => {
          banner.classList.add('hidden');
        };
      };

      if (reg.waiting && navigator.serviceWorker.controller) {
        showUpdateBanner(reg.waiting);
      }

      reg.addEventListener('updatefound', () => {
        const newWorker = reg.installing;
        if (!newWorker) return;
        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            showUpdateBanner(newWorker);
          }
        });
      });
    }).catch((err) => {
      console.warn('SW registration failed:', err);
    });
  }

  // --------------------------------------------------------------------------
  // REGISTER CORE VIEW RENDERERS & BOOT
  // --------------------------------------------------------------------------
  registerViewRenderer('today', renderToday);
  registerViewRenderer('tasks', renderTasksView);
  registerViewRenderer('habits', renderHabitsView);
  registerViewRenderer('mandala', () => renderPhaseStub(
    'view-mandala',
    '64-Goal Mandala Chart',
    'Interactive 9×9 Harada Method grid with mobile 3×3 pillar zoom, task/habit linking, and live progress rollup arrives in Phase 3.',
    'Coming in Phase 3'
  ));
  registerViewRenderer('calendar', () => renderPhaseStub(
    'view-calendar',
    'Calendar & Google Sync',
    'Month, Week, and Day views combining Google Calendar events, time-blocked tasks, habit heat dots, and journal indicators arrive in Phase 3.',
    'Coming in Phase 3'
  ));
  registerViewRenderer('journal', () => renderPhaseStub(
    'view-journal',
    'Structured Journal',
    'Mood & energy tracking, wins, gratitude, reflection, client-side compressed Drive photos, and monthly Google Docs sync arrive in Phase 4.',
    'Coming in Phase 4'
  ));
  registerViewRenderer('vision', () => renderPhaseStub(
    'view-vision',
    'Dual-Mode Vision Board',
    'Switch effortlessly between a filterable Masonry Grid and a Freeform drag-and-drop Canvas synced to Google Sheets & Drive in Phase 4.',
    'Coming in Phase 4'
  ));
  registerViewRenderer('books', () => renderPhaseStub(
    'view-books',
    '52-Book Challenge',
    'Track your 2027 reading list across 52 weeks with page steppers, Mandala pillars, covers, and takeaways.',
    'Loading Books module…'
  ));
  registerViewRenderer('review', () => renderPhaseStub(
    'view-review',
    'Weekly & Monthly Review',
    'Live KPI strip, pillar momentum ranking, mood & energy SVG trend chart, and one-click Google Doc summary arrive in Phase B.',
    'Coming in Phase B'
  ));

  // --------------------------------------------------------------------------
  // ANDROID WIDGET SNAPSHOT BRIDGE & DEEP-LINK ROUTING
  // Strictly excludes SECRET_SYNC_KEY, apiUrl, and private Journal text.
  // --------------------------------------------------------------------------
  const WIDGET_SNAPSHOT_KEY = 'lifeos_2027_widget_snapshot';
  let widgetExportTimer = null;
  let lastWidgetSignature = '';

  function readLocalJsonFallback(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function buildWidgetSnapshot() {
    const today = toDateStr();
    const theme = getTheme();
    const timezone = (state._meta && state._meta.calendarTimeZone)
      || (typeof Intl !== 'undefined' && Intl.DateTimeFormat().resolvedOptions().timeZone)
      || 'Asia/Baghdad';

    // MIT IDs (from Discipline Mode if loaded, else direct localStorage fallback)
    const activeTasks = getActive('Tasks');
    const activeTaskIds = new Set(activeTasks.map((t) => t.id));
    let rawMitIds = [];
    if (window.LifeOS.discipline && typeof window.LifeOS.discipline.getMitsForDate === 'function') {
      rawMitIds = window.LifeOS.discipline.getMitsForDate(today);
    } else {
      const mitMap = readLocalJsonFallback('lifeos_2027_mit_pins', {});
      rawMitIds = Array.isArray(mitMap[today]) ? mitMap[today] : [];
    }
    const mitIds = rawMitIds.filter((id) => activeTaskIds.has(id)).slice(0, 3);
    const mitSet = new Set(mitIds);

    const todayTasks = activeTasks
      .filter((t) => {
        if (!t.completed) {
          return t.dueDate === today
            || (t.dueDate && t.dueDate < today)
            || mitSet.has(t.id);
        }
        return t.dueDate === today || (t.completedAt && String(t.completedAt).slice(0, 10) === today);
      })
      .sort((a, b) => sortTasks(a, b, today));

    const compactTask = (t) => ({
      id: String(t.id || ''),
      title: String(t.title || '').trim().slice(0, 140),
      dueDate: String(t.dueDate || ''),
      startTime: String(t.startTime || ''),
      endTime: String(t.endTime || ''),
      priority: ['low', 'medium', 'high'].includes(t.priority) ? t.priority : 'medium',
      completed: Boolean(t.completed),
      isMit: mitSet.has(t.id),
      overdue: Boolean(!t.completed && t.dueDate && t.dueDate < today),
    });

    const mits = todayTasks.filter((t) => mitSet.has(t.id)).slice(0, 3).map(compactTask);
    const tasks = todayTasks.filter((t) => !t.completed && !mitSet.has(t.id)).slice(0, 12).map(compactTask);

    // Today's scheduled habits
    const scheduledHabits = getActive('Habits').filter((h) => isHabitScheduledOn(h, today));
    const habits = scheduledHabits.slice(0, 12).map((h) => {
      const log = getHabitLog(h.id, today);
      const isNumeric = h.type === 'numeric';
      const target = isNumeric ? (Number(h.targetValue) || 1) : 1;
      const value = log ? (Number(log.value) || 0) : 0;
      const completed = Boolean(log && log.completed);
      return {
        id: String(h.id || ''),
        title: String(h.title || '').trim().slice(0, 120),
        type: isNumeric ? 'numeric' : 'boolean',
        value,
        targetValue: target,
        unit: isNumeric ? String(h.unit || '').trim().slice(0, 20) : '',
        completed,
        streak: computeHabitStreak(h, today),
        neverMissTwice: Boolean(window.LifeOS.discipline?.isNeverMissTwice(h, today)),
        color: safeColor(h.color, '#059669'),
      };
    });

    // Q1 Non-Negotiables
    const q1Raw = (window.LifeOS.discipline && typeof window.LifeOS.discipline.getQ1State === 'function')
      ? window.LifeOS.discipline.getQ1State()
      : readLocalJsonFallback('lifeos_2027_q1_pins', { label: 'Q1 2027 · Jan–Mar', cellIds: [] });
    const q1Label = (q1Raw && typeof q1Raw.label === 'string' && q1Raw.label.trim())
      ? q1Raw.label.trim().slice(0, 60)
      : 'Q1 2027 · Jan–Mar';
    const q1CellIds = q1Raw && Array.isArray(q1Raw.cellIds) ? q1Raw.cellIds.slice(0, 3) : [];
    const mandalaCells = state.Mandala || [];
    const cellMap = new Map();
    const pillarMap = new Map();
    mandalaCells.forEach((c) => {
      if (c && c.cellId) cellMap.set(c.cellId, c);
      if (c && c.type === 'pillar') pillarMap.set(Number(c.pillarIndex), c);
    });
    const q1Goals = q1CellIds
      .map((id) => cellMap.get(id))
      .filter(Boolean)
      .map((cell) => {
        const parent = cell.type === 'pillar' ? cell : pillarMap.get(Number(cell.pillarIndex));
        return {
          cellId: String(cell.cellId || ''),
          title: String((cell.title && cell.title.trim()) || (parent && parent.title) || 'Goal').slice(0, 100),
          pillarTitle: String((parent && parent.title) || 'Mandala').slice(0, 40),
          color: safeColor(cell.color || (parent && parent.color), '#059669'),
          progressPct: Math.min(100, Math.max(0, Math.round(Number(cell.progressPct) || 0))),
        };
      });

    return {
      date: today,
      theme,
      timezone,
      mits,
      tasks,
      habits,
      q1: {
        label: q1Label,
        goals: q1Goals,
      },
      stats: {
        tasksDone: todayTasks.filter((t) => t.completed).length,
        tasksTotal: todayTasks.length,
        habitsDone: scheduledHabits.filter((h) => {
          const log = getHabitLog(h.id, today);
          return Boolean(log && log.completed);
        }).length,
        habitsTotal: scheduledHabits.length,
      },
      updatedAt: nowIso(),
    };
  }

  function exportWidgetSnapshot({ force = false } = {}) {
    try {
      const snapshot = buildWidgetSnapshot();
      const sigPayload = Object.assign({}, snapshot, { updatedAt: '' });
      const sig = JSON.stringify(sigPayload);
      if (!force && sig === lastWidgetSignature) {
        return snapshot;
      }
      lastWidgetSignature = sig;
      const json = JSON.stringify(snapshot);
      try {
        localStorage.setItem(WIDGET_SNAPSHOT_KEY, json);
      } catch {
        // Ignore storage quota errors
      }
      if (window.AndroidWidgetBridge && typeof window.AndroidWidgetBridge.saveSnapshot === 'function') {
        window.AndroidWidgetBridge.saveSnapshot(json);
      }
      return snapshot;
    } catch (err) {
      console.warn('Widget snapshot export failed:', err);
      return null;
    }
  }

  function scheduleWidgetSnapshotExport({ immediate = false, force = false } = {}) {
    clearTimeout(widgetExportTimer);
    if (immediate) {
      return exportWidgetSnapshot({ force });
    }
    widgetExportTimer = setTimeout(() => {
      exportWidgetSnapshot({ force });
    }, 150);
  }

  function drainWidgetActions() {
    if (!window.AndroidWidgetBridge || typeof window.AndroidWidgetBridge.consumePendingActions !== 'function') {
      return 0;
    }
    let raw = '';
    try {
      raw = window.AndroidWidgetBridge.consumePendingActions() || '';
    } catch (err) {
      console.warn('Failed to read widget actions:', err);
      return 0;
    }
    if (!raw) return 0;

    let actions = [];
    try {
      const parsed = JSON.parse(raw);
      actions = Array.isArray(parsed) ? parsed : [];
    } catch {
      return 0;
    }
    if (actions.length === 0) return 0;

    let applied = 0;
    const today = toDateStr();
    const activeHabits = getActive('Habits');

    actions.forEach((act) => {
      if (!act || act.action !== 'toggleHabit' || !act.habitId) return;
      const habit = activeHabits.find((h) => h.id === act.habitId);
      if (!habit) return;
      const ds = (typeof act.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(act.date)) ? act.date : today;
      const log = getHabitLog(habit.id, ds);
      const isNumeric = habit.type === 'numeric';
      const target = isNumeric ? (Number(habit.targetValue) || 1) : 1;
      const currentVal = log ? (Number(log.value) || 0) : 0;
      const completed = Boolean(log && log.completed);
      const nextVal = isNumeric
        ? (completed ? 0 : Math.min(target, currentVal + 1))
        : (completed ? 0 : 1);
      setHabitLog(habit, ds, nextVal);
      applied++;
    });

    if (applied > 0) {
      scheduleWidgetSnapshotExport({ immediate: true, force: true });
      toast(
        applied === 1 ? 'Synced 1 widget habit check-in' : `Synced ${applied} widget habit check-ins`,
        'success',
        2600
      );
    }
    return applied;
  }

  function handleHashRoute(rawHash) {
    const cleaned = String(rawHash || '').replace(/^#/, '').trim();
    const qIdx = cleaned.indexOf('?');
    const route = (qIdx >= 0 ? cleaned.slice(0, qIdx) : cleaned).trim().toLowerCase();
    const query = qIdx >= 0 ? cleaned.slice(qIdx) : '';

    if (route === 'braindump') {
      const autoVoice = /[?&](voice|mic)=1\b/i.test(query);
      navigateTo('today');
      if (window.LifeOS.brainDump && typeof window.LifeOS.brainDump.openModal === 'function') {
        window.LifeOS.brainDump.openModal({ autoVoice });
      } else {
        window.LifeOS._pendingBrainDump = { autoVoice };
      }
      return;
    }

    navigateTo(VIEW_TITLES[route] ? route : 'today');
  }

  // Public namespace so Phases 3, 4 & v2.0 modules plug in cleanly
  window.LifeOS = {
    getState: () => state,
    getConfig: () => config,
    isConfigured,
    store: {
      upsertRecord,
      softDeleteRecord,
      softDeleteWithUndo,
      toggleTaskComplete,
      getActive,
      subscribe,
      persistState,
      markDirty,
      getHabitLog,
      setHabitLog,
      isHabitScheduledOn,
      computeHabitStreak,
      getHabitScheduleDays,
      getMandalaGoalLabel,
      populateMandalaSelect,
    },
    sync: {
      syncNow,
      syncGoogleTasks,
      getGoogleTasksStatus: () => gTasksSyncState.status,
      apiPost,
      scheduleBackgroundSync,
      getStatus: () => syncState.status,
    },
    widgets: {
      exportSnapshot: () => exportWidgetSnapshot({ force: true }),
      getSnapshot: buildWidgetSnapshot,
      drainPendingActions: drainWidgetActions,
    },
    ui: {
      navigateTo,
      openMandalaCell: (cellId) => {
        navigateTo('mandala');
        if (cellId && window.LifeOS.mandala?.focusAndOpenCell) {
          window.LifeOS.mandala.focusAndOpenCell(cellId);
        } else if (cellId && window.LifeOS.mandala?.openMandalaDrawer) {
          window.LifeOS.mandala.openMandalaDrawer(cellId);
        }
      },
      registerViewRenderer,
      renderCurrentView,
      openTaskModal,
      openHabitModal,
      openSettingsModal,
      openModal,
      closeModal,
      toast,
      getTheme,
      setTheme,
      toggleTheme,
      icons: UI_ICONS,
      moods: MOODS,
      energies: ENERGIES,
    },
    utils: {
      escapeHtml,
      safeColor,
      uid,
      nowIso,
      toDateStr,
      parseLocalDate,
      addDays,
      addMonths,
      formatFriendlyDate,
      formatTime12,
      safeJsonArray,
      get2027Progress,
      getReadingPace,
    },
  };

  function boot() {
    isBooted = true;
    updateThemeButtons(document.documentElement.getAttribute('data-theme') || 'light');
    bindGlobalListeners();
    subscribe(() => renderCurrentView());
    refreshInitialSyncStatus();

    handleHashRoute(location.hash);
    drainWidgetActions();
    scheduleWidgetSnapshotExport({ immediate: true, force: true });

    // Re-export once all deferred modules (mandala.js, discipline.js, braindump.js) finish loading
    window.addEventListener('load', () => {
      drainWidgetActions();
      scheduleWidgetSnapshotExport({ immediate: true, force: true });
    }, { once: true });

    registerServiceWorker();

    // Periodic auto-sync every 20s while the tab is visible & online
    setInterval(() => {
      if (
        document.visibilityState === 'visible' &&
        isConfigured() &&
        navigator.onLine &&
        !syncState.inFlight
      ) {
        syncNow({ silent: true });
      }
    }, 20000);

    // Prompt first-launch setup gently without blocking offline access
    if (!isConfigured()) {
      setTimeout(() => openSettingsModal(), 350);
    } else if (navigator.onLine) {
      syncState.lastFocusPullMs = Date.now();
      syncNow({ silent: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
