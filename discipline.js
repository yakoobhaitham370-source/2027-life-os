/**
 * ============================================================================
 * 2027 Life OS — Discipline Mode (Local-First)
 * - Q1 Non-Negotiables (up to 3 pinned Mandala goals with live rollup)
 * - Daily MIT Pins (max 3 Most Important Tasks per day)
 * - "Never Miss Twice" Habit Alert (respects custom weekly schedules)
 * - 2-Minute Evening Shutdown Modal (roll over tasks, pick tomorrow's MITs,
 *   Mood/Energy check-in, and Minimum Viable Day toggle synced via JournalMeta)
 *
 * LocalStorage keys (zero backend / Sheets schema changes):
 *   - lifeos_2027_q1_pins  : { label: 'Q1 2027 · Jan–Mar', cellIds: [] }
 *   - lifeos_2027_mit_pins : { [YYYY-MM-DD]: [taskId1, taskId2, taskId3] }
 *   - lifeos_2027_mvd_logs : { [YYYY-MM-DD]: { enabled: true, note: '', closedAt: 'ISO' } }
 * ============================================================================
 */
(() => {
  'use strict';

  const { store, ui, utils } = window.LifeOS;
  const { escapeHtml, safeColor, uid, nowIso, toDateStr, parseLocalDate, addDays, safeJsonArray } = utils;

  const KEYS = {
    Q1: 'lifeos_2027_q1_pins',
    MIT: 'lifeos_2027_mit_pins',
    MVD: 'lifeos_2027_mvd_logs',
  };

  const DEFAULT_Q1_LABEL = 'Q1 2027 · Jan–Mar';
  const MAX_Q1_GOALS = 3;
  const MAX_MITS = 3;

  const MOODS = ui.moods || [];
  const ENERGIES = ui.energies || [];
  const CHECK_ICON = (ui.icons && ui.icons.check) || '';
  const STAR_FILLED_ICON = (ui.icons && ui.icons.starFilled) || '';
  const STAR_OUTLINE_ICON = (ui.icons && ui.icons.starOutline) || '';

  // --------------------------------------------------------------------------
  // STORAGE HELPERS
  // --------------------------------------------------------------------------
  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch {
      return fallback;
    }
  }

  function writeJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (err) {
      console.error('Discipline Mode storage error:', err);
    }
  }

  // --------------------------------------------------------------------------
  // 1. Q1 NON-NEGOTIABLES
  // --------------------------------------------------------------------------
  function getQ1State() {
    const raw = readJson(KEYS.Q1, null);
    const label = raw && typeof raw.label === 'string' && raw.label.trim()
      ? raw.label.trim()
      : DEFAULT_Q1_LABEL;
    const cellIds = raw && Array.isArray(raw.cellIds)
      ? raw.cellIds.map((id) => String(id || '').trim()).filter(Boolean).slice(0, MAX_Q1_GOALS)
      : [];
    return { label, cellIds };
  }

  function saveQ1State(next) {
    const label = next && typeof next.label === 'string' && next.label.trim()
      ? next.label.trim().slice(0, 60)
      : DEFAULT_Q1_LABEL;
    const unique = [];
    (next && Array.isArray(next.cellIds) ? next.cellIds : []).forEach((id) => {
      const clean = String(id || '').trim();
      if (clean && !unique.includes(clean) && unique.length < MAX_Q1_GOALS) {
        unique.push(clean);
      }
    });
    const saved = { label, cellIds: unique };
    writeJson(KEYS.Q1, saved);
    ui.renderCurrentView();
    return saved;
  }

  function renderQ1StripHtml(options = {}) {
    const compact = Boolean(options && options.compact);
    // Refresh live Mandala rollup percentages first (silent, no sync spam)
    if (window.LifeOS.mandala && typeof window.LifeOS.mandala.recalculateMandalaRollups === 'function') {
      window.LifeOS.mandala.recalculateMandalaRollups({ silent: true });
    }

    const q1 = getQ1State();
    const allCells = window.LifeOS.getState().Mandala || [];
    const cellMap = new Map();
    const pillarMap = new Map();
    allCells.forEach((c) => {
      cellMap.set(c.cellId, c);
      if (c.type === 'pillar') pillarMap.set(Number(c.pillarIndex), c);
    });

    const pinnedCells = q1.cellIds.map((id) => cellMap.get(id)).filter(Boolean);

    if (compact) {
      if (pinnedCells.length === 0) {
        return `
          <div class="q1-anchor-bar" aria-label="Q1 non-negotiables">
            <span class="q1-sprint-label">${escapeHtml(q1.label)}</span>
            <span class="q1-anchor-empty">Pin up to 3 quarterly goals</span>
            <button type="button" class="btn btn-secondary btn-sm q1-anchor-edit" data-q1-edit>Pick 3</button>
          </div>
        `;
      }

      const inlineChips = pinnedCells.map((cell) => {
        const parentPillar = cell.type === 'pillar' ? cell : pillarMap.get(Number(cell.pillarIndex));
        const color = safeColor(cell.color || (parentPillar && parentPillar.color), '#0f766e');
        const pillarName = parentPillar ? (parentPillar.title || 'Pillar') : 'Mandala';
        const title = cell.title && cell.title.trim()
          ? cell.title.trim()
          : (cell.type === 'goal' ? `Goal ${(Number(cell.goalIndex) || 0) + 1}` : pillarName);
        const pct = Math.min(100, Math.max(0, Number(cell.progressPct) || 0));
        return `
          <button type="button" class="q1-anchor-chip" data-q1-open="${escapeHtml(cell.cellId)}" title="${escapeHtml(pillarName)}: ${escapeHtml(title)} (${pct}%)">
            <span class="chip-dot" style="background:${escapeHtml(color)};"></span>
            <span class="q1-anchor-chip-title rtl-safe bidi-auto" dir="auto">${escapeHtml(title)}</span>
            <span class="q1-anchor-chip-pct tabular">${pct}%</span>
          </button>
        `;
      }).join('');

      return `
        <div class="q1-anchor-bar" aria-label="Q1 non-negotiables">
          <span class="q1-sprint-label">${escapeHtml(q1.label)}</span>
          <div class="q1-anchor-chips">${inlineChips}</div>
          <button type="button" class="btn btn-ghost btn-sm q1-anchor-edit" data-q1-edit>Edit</button>
        </div>
      `;
    }

    if (pinnedCells.length === 0) {
      return `
        <div class="card bento-q1">
          <div class="q1-empty-row">
            <div class="q1-empty-copy">
              <span class="q1-sprint-label">${escapeHtml(q1.label)}</span>
              <span class="q1-empty-text">Pin up to 3 non-negotiable Mandala goals for the quarter.</span>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" data-q1-edit>Pick 3 Goals</button>
          </div>
        </div>
      `;
    }

    const cardsHtml = pinnedCells.map((cell) => {
      const parentPillar = cell.type === 'pillar' ? cell : pillarMap.get(Number(cell.pillarIndex));
      const color = safeColor(cell.color || (parentPillar && parentPillar.color), '#0f766e');
      const pillarName = parentPillar ? (parentPillar.title || 'Pillar') : 'Mandala';
      const title = cell.title && cell.title.trim()
        ? cell.title.trim()
        : (cell.type === 'goal' ? `Goal ${(Number(cell.goalIndex) || 0) + 1}` : pillarName);
      const pct = Math.min(100, Math.max(0, Number(cell.progressPct) || 0));

      return `
        <button type="button" class="q1-card" data-q1-open="${escapeHtml(cell.cellId)}" style="--q1-color:${escapeHtml(color)};">
          <div class="q1-card-top">
            <span class="q1-pillar rtl-safe bidi-auto" dir="auto">
              <span class="chip-dot" style="background:${escapeHtml(color)};"></span>
              ${escapeHtml(pillarName)}
            </span>
            <span class="q1-pct tabular">${pct}%</span>
          </div>
          <div class="q1-card-title rtl-safe bidi-auto" dir="auto">${escapeHtml(title)}</div>
          <div class="progress-track q1-track">
            <div class="progress-fill" style="width:${pct}%;background:${escapeHtml(color)};"></div>
          </div>
        </button>
      `;
    }).join('');

    return `
      <div class="card bento-q1">
        <div class="q1-header">
          <div class="q1-title-group">
            <span class="q1-sprint-label">${escapeHtml(q1.label)}</span>
            <span class="q1-count tabular">${pinnedCells.length}/${MAX_Q1_GOALS} Non-Negotiables</span>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-q1-edit>Edit Q1</button>
        </div>
        <div class="q1-grid">${cardsHtml}</div>
      </div>
    `;
  }

  function ensureQ1Modal() {
    let modal = document.getElementById('q1PickerModal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'q1PickerModal';
    modal.className = 'modal-backdrop hidden';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'q1ModalTitle');
    modal.innerHTML = `
      <div class="modal">
        <div class="modal-header">
          <h2 id="q1ModalTitle">Q1 Non-Negotiables</h2>
          <button type="button" class="icon-btn sm" id="closeQ1ModalBtn" aria-label="Close Q1 picker">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </div>
        <div class="modal-body" id="q1ModalBody"></div>
        <div class="modal-footer">
          <span class="field-hint tabular" id="q1SelectedCount">0/3 selected</span>
          <div class="modal-footer-right">
            <button type="button" class="btn btn-ghost" id="cancelQ1ModalBtn">Cancel</button>
            <button type="button" class="btn btn-primary" id="saveQ1ModalBtn">Save Q1</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const close = () => modal.classList.add('hidden');
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
    modal.querySelector('#closeQ1ModalBtn').addEventListener('click', close);
    modal.querySelector('#cancelQ1ModalBtn').addEventListener('click', close);
    return modal;
  }

  function openQ1PickerModal() {
    const modal = ensureQ1Modal();
    const body = modal.querySelector('#q1ModalBody');
    const countEl = modal.querySelector('#q1SelectedCount');
    const current = getQ1State();
    let draftIds = current.cellIds.slice();

    const allCells = window.LifeOS.getState().Mandala || [];
    const pillars = allCells
      .filter((c) => c.type === 'pillar')
      .sort((a, b) => Number(a.pillarIndex) - Number(b.pillarIndex));

    const updateCount = () => {
      countEl.textContent = `${draftIds.length}/${MAX_Q1_GOALS} selected`;
    };

    const groupsHtml = pillars.map((p) => {
      const color = safeColor(p.color, '#059669');
      const namedGoals = allCells
        .filter((g) => g.type === 'goal' && Number(g.pillarIndex) === Number(p.pillarIndex) && g.title && g.title.trim())
        .sort((a, b) => Number(a.goalIndex) - Number(b.goalIndex));

      const options = namedGoals.length > 0 ? namedGoals : [p];
      const isFallback = namedGoals.length === 0;

      return `
        <div class="q1-picker-group">
          <div class="q1-picker-group-head">
            <span class="chip-dot" style="background:${escapeHtml(color)};"></span>
            <span>${escapeHtml(p.title)}</span>
            ${isFallback ? '<span class="q1-fallback-tag">Pillar</span>' : ''}
          </div>
          <div class="q1-picker-options">
            ${options.map((opt) => {
              const selected = draftIds.includes(opt.cellId);
              const pct = Math.min(100, Math.max(0, Number(opt.progressPct) || 0));
              return `
                <button type="button" class="q1-option-btn${selected ? ' selected' : ''}" data-q1-pick="${escapeHtml(opt.cellId)}">
                  <span class="q1-option-check">${selected ? CHECK_ICON : ''}</span>
                  <span class="q1-option-title rtl-safe" dir="auto">${escapeHtml(opt.title)}</span>
                  <span class="q1-option-pct tabular">${pct}%</span>
                </button>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }).join('');

    body.innerHTML = `
      <div class="field">
        <label for="q1LabelInput">Sprint Label</label>
        <input id="q1LabelInput" type="text" class="input rtl-safe" dir="auto" maxlength="60" value="${escapeHtml(current.label)}" placeholder="Q1 2027 · Jan–Mar" />
      </div>
      <p class="field-hint">Select up to <strong>3</strong> non-negotiable goals from your Mandala Chart. Live progress rolls up automatically from linked tasks and habits.</p>
      <div class="q1-picker-list">${groupsHtml}</div>
    `;

    updateCount();

    body.querySelectorAll('[data-q1-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.q1Pick;
        if (draftIds.includes(id)) {
          draftIds = draftIds.filter((x) => x !== id);
          btn.classList.remove('selected');
          btn.querySelector('.q1-option-check').innerHTML = '';
        } else {
          if (draftIds.length >= MAX_Q1_GOALS) {
            ui.toast(`Max ${MAX_Q1_GOALS} Q1 goals — unselect one first`, 'default', 2600);
            return;
          }
          draftIds.push(id);
          btn.classList.add('selected');
          btn.querySelector('.q1-option-check').innerHTML = CHECK_ICON;
        }
        updateCount();
      });
    });

    const saveBtn = modal.querySelector('#saveQ1ModalBtn');
    const freshSaveBtn = saveBtn.cloneNode(true);
    saveBtn.parentNode.replaceChild(freshSaveBtn, saveBtn);
    freshSaveBtn.addEventListener('click', () => {
      const label = body.querySelector('#q1LabelInput').value.trim() || DEFAULT_Q1_LABEL;
      saveQ1State({ label, cellIds: draftIds });
      modal.classList.add('hidden');
      ui.toast('Q1 non-negotiables saved', 'success', 2400);
    });

    modal.classList.remove('hidden');
  }

  // --------------------------------------------------------------------------
  // 2. DAILY MIT PINS (Max 3 per date)
  // --------------------------------------------------------------------------
  function readMitMap() {
    return readJson(KEYS.MIT, {});
  }

  function getMitsForDate(dateStr = toDateStr()) {
    const map = readMitMap();
    const rawIds = Array.isArray(map[dateStr]) ? map[dateStr] : [];
    const activeIds = new Set(store.getActive('Tasks').map((t) => t.id));
    return rawIds.filter((id) => activeIds.has(id)).slice(0, MAX_MITS);
  }

  function isMitPinned(taskId, dateStr = toDateStr()) {
    if (!taskId) return false;
    return getMitsForDate(dateStr).includes(taskId);
  }

  function toggleMitPin(taskId, dateStr = toDateStr(), options = {}) {
    if (!taskId) return false;
    const map = readMitMap();
    const activeIds = new Set(store.getActive('Tasks').map((t) => t.id));
    const current = (Array.isArray(map[dateStr]) ? map[dateStr] : []).filter((id) => activeIds.has(id));

    let pinnedNow = false;
    if (current.includes(taskId)) {
      map[dateStr] = current.filter((id) => id !== taskId);
      pinnedNow = false;
    } else {
      if (current.length >= MAX_MITS) {
        ui.toast('Max 3 MITs per day — unpin one first', 'default', 2600);
        return false;
      }
      map[dateStr] = current.concat(taskId);
      pinnedNow = true;
    }
    writeJson(KEYS.MIT, map);
    if (!options.silent) ui.renderCurrentView();
    return pinnedNow;
  }

  function unpinMit(taskId, dateStr) {
    const map = readMitMap();
    if (!Array.isArray(map[dateStr])) return;
    const next = map[dateStr].filter((id) => id !== taskId);
    if (next.length !== map[dateStr].length) {
      map[dateStr] = next;
      writeJson(KEYS.MIT, map);
    }
  }

  // --------------------------------------------------------------------------
  // 3. "NEVER MISS TWICE" HABIT CHECK
  // --------------------------------------------------------------------------
  function isNeverMissTwice(habit, todayStr = toDateStr()) {
    if (!habit || !habit.id) return false;
    // 1. Must be scheduled today
    if (!store.isHabitScheduledOn(habit, todayStr)) return false;

    // 2. Today's log must NOT be completed
    const todayLog = store.getHabitLog(habit.id, todayStr);
    if (todayLog && todayLog.completed) return false;

    // 3. Walk backward (offset 1..30) skipping rest days to find the most recent scheduled day
    let prevScheduledDate = null;
    for (let offset = 1; offset <= 30; offset++) {
      const ds = addDays(todayStr, -offset);
      if (store.isHabitScheduledOn(habit, ds)) {
        prevScheduledDate = ds;
        break;
      }
    }
    if (!prevScheduledDate) return false;

    const prevLog = store.getHabitLog(habit.id, prevScheduledDate);
    if (prevLog && prevLog.completed) return false;

    // 4. Require at least one earlier HabitLogs entry strictly before prevScheduledDate
    const allLogs = window.LifeOS.getState().HabitLogs || [];
    const hasEarlierLog = allLogs.some(
      (l) => l && l.habitId === habit.id && l.date && l.date < prevScheduledDate
    );
    return hasEarlierLog;
  }

  // --------------------------------------------------------------------------
  // 4. MINIMUM VIABLE DAY & 2-MINUTE EVENING SHUTDOWN MODAL
  // --------------------------------------------------------------------------
  function readMvdLogs() {
    return readJson(KEYS.MVD, {});
  }

  function getMvdForDate(dateStr = toDateStr()) {
    const logs = readMvdLogs();
    return logs[dateStr] || null;
  }

  function isDayClosed(dateStr = toDateStr()) {
    const rec = getMvdForDate(dateStr);
    return Boolean(rec && rec.closedAt);
  }

  function ensureShutdownModal() {
    let modal = document.getElementById('shutdownModal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'shutdownModal';
    modal.className = 'modal-backdrop hidden';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'shutdownModalTitle');
    modal.innerHTML = `
      <div class="modal shutdown-modal">
        <div class="modal-header">
          <div>
            <h2 id="shutdownModalTitle">Evening Shutdown</h2>
            <p class="card-subtitle" style="margin-top:2px;">2-minute close-out to protect tomorrow's focus</p>
          </div>
          <button type="button" class="icon-btn sm" id="closeShutdownModalBtn" aria-label="Close evening shutdown">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </div>
        <div class="modal-body" id="shutdownModalBody"></div>
        <div class="modal-footer">
          <button type="button" class="btn btn-ghost" id="cancelShutdownModalBtn">Close</button>
          <div class="modal-footer-right">
            <button type="button" class="btn btn-primary" id="completeShutdownBtn">Complete Shutdown</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const close = () => modal.classList.add('hidden');
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
    modal.querySelector('#closeShutdownModalBtn').addEventListener('click', close);
    modal.querySelector('#cancelShutdownModalBtn').addEventListener('click', close);
    return modal;
  }

  function openShutdownModal() {
    const modal = ensureShutdownModal();
    const body = modal.querySelector('#shutdownModalBody');
    const today = toDateStr();
    const tomorrow = addDays(today, 1);

    const existingJournal = store.getActive('JournalMeta').find((j) => j.date === today) || null;
    const existingMvd = getMvdForDate(today);

    let draftMood = existingJournal && existingJournal.mood !== '' && existingJournal.mood !== null && existingJournal.mood !== undefined
      ? Number(existingJournal.mood)
      : '';
    let draftEnergy = existingJournal && existingJournal.energy !== '' && existingJournal.energy !== null && existingJournal.energy !== undefined
      ? Number(existingJournal.energy)
      : '';
    let draftMvdEnabled = Boolean(existingMvd && existingMvd.enabled);
    let draftMvdNote = existingMvd && existingMvd.note ? String(existingMvd.note) : '';

    const renderBody = () => {
      const allTasks = store.getActive('Tasks');
      const unfinishedToday = allTasks.filter((t) => !t.completed && t.dueDate && t.dueDate <= today);
      const tomorrowTasks = allTasks.filter((t) => !t.completed && t.dueDate === tomorrow);
      const tomorrowMits = getMitsForDate(tomorrow);

      body.innerHTML = `
        <!-- Step 1: Roll Over Unfinished Today Tasks -->
        <div class="shutdown-section">
          <div class="shutdown-section-head">
            <h3>1. Unfinished Today <span class="tabular shutdown-count">${unfinishedToday.length}</span></h3>
            ${unfinishedToday.length > 0
              ? `<button type="button" class="btn btn-secondary btn-sm" id="sdRolloverAllBtn">Roll Over All to Tomorrow</button>`
              : ''}
          </div>
          ${unfinishedToday.length > 0
            ? `<div class="shutdown-task-list">
                ${unfinishedToday.map((t) => `
                  <div class="shutdown-task-row">
                    <span class="shutdown-task-title">${escapeHtml(t.title)}</span>
                    <button type="button" class="btn btn-ghost btn-sm" data-sd-rollover="${escapeHtml(t.id)}">→ Tomorrow</button>
                  </div>
                `).join('')}
              </div>`
            : `<p class="shutdown-empty-hint">Clean slate — zero unfinished tasks left for today.</p>`}
        </div>

        <div class="sidebar-divider" style="margin:2px 0;"></div>

        <!-- Step 2: Pick Tomorrow's MITs (Max 3) -->
        <div class="shutdown-section">
          <div class="shutdown-section-head">
            <h3>2. Tomorrow's MITs <span class="tabular shutdown-count">${tomorrowMits.length}/${MAX_MITS}</span></h3>
          </div>
          <form id="sdQuickTomorrowForm" class="quick-add-bar" style="margin-bottom:8px;">
            <input id="sdQuickTomorrowInput" type="text" class="input" placeholder="Quick-add a task for tomorrow…" maxlength="200" autocomplete="off" />
            <button type="submit" class="btn btn-secondary">Add</button>
          </form>
          ${tomorrowTasks.length > 0
            ? `<div class="shutdown-task-list">
                ${tomorrowTasks.map((t) => {
                  const pinned = tomorrowMits.includes(t.id);
                  return `
                    <button type="button" class="shutdown-task-row clickable${pinned ? ' pinned' : ''}" data-sd-mit="${escapeHtml(t.id)}">
                      <span class="sd-star${pinned ? ' active' : ''}" aria-hidden="true">${pinned ? STAR_FILLED_ICON : STAR_OUTLINE_ICON}</span>
                      <span class="shutdown-task-title rtl-safe" dir="auto">${escapeHtml(t.title)}</span>
                      <span class="shutdown-mit-tag">${pinned ? 'MIT' : 'Pin'}</span>
                    </button>
                  `;
                }).join('')}
              </div>`
            : `<p class="shutdown-empty-hint">No tasks scheduled for tomorrow yet. Add one above or roll over unfinished tasks.</p>`}
        </div>

        <div class="sidebar-divider" style="margin:2px 0;"></div>

        <!-- Step 3: Quick Check-In & Minimum Viable Day -->
        <div class="shutdown-section">
          <div class="shutdown-section-head">
            <h3>3. Quick Check-In &amp; Close-Out</h3>
          </div>
          <div class="field-row">
            <div class="field">
              <label>Mood</label>
              <div class="rating-pills">
                ${MOODS.map((m) => `
                  <button type="button" class="rating-btn${Number(draftMood) === m.value ? ' selected' : ''}" data-sd-mood="${m.value}" title="${m.label}" aria-label="${m.label} (${m.value}/5)">
                    ${m.icon}
                    <span class="tabular">${m.value}</span>
                  </button>
                `).join('')}
              </div>
            </div>
            <div class="field">
              <label>Energy</label>
              <div class="rating-pills">
                ${ENERGIES.map((en) => `
                  <button type="button" class="rating-btn${Number(draftEnergy) === en.value ? ' selected' : ''}" data-sd-energy="${en.value}" title="${en.label}" aria-label="${en.label} (${en.value}/5)">
                    ${en.icon}
                    <span class="tabular">${en.value}</span>
                  </button>
                `).join('')}
              </div>
            </div>
          </div>

          <label class="mvd-toggle-row" for="sdMvdCheckbox">
            <input type="checkbox" id="sdMvdCheckbox"${draftMvdEnabled ? ' checked' : ''} />
            <span>Heavy day — mark as <strong>Minimum Viable Day</strong></span>
          </label>
          <div class="field${draftMvdEnabled ? '' : ' hidden'}" id="sdMvdNoteWrap">
            <label for="sdMvdNoteInput">Optional note</label>
            <input id="sdMvdNoteInput" type="text" class="input" maxlength="160" value="${escapeHtml(draftMvdNote)}" placeholder="e.g. Long shift, did 15m focus + 5 pages" />
          </div>
        </div>
      `;

      // Step 1 bindings
      body.querySelector('#sdRolloverAllBtn')?.addEventListener('click', () => {
        const snapshot = unfinishedToday.map((t) => ({ id: t.id, prevDueDate: t.dueDate }));
        snapshot.forEach((item) => {
          store.upsertRecord('Tasks', { id: item.id, dueDate: tomorrow });
          unpinMit(item.id, today);
        });
        renderBody();
        ui.toast(`Moved ${snapshot.length} task${snapshot.length === 1 ? '' : 's'} to tomorrow`, 'default', 5000, {
          label: 'Undo',
          onClick: () => {
            snapshot.forEach((item) => {
              store.upsertRecord('Tasks', { id: item.id, dueDate: item.prevDueDate });
            });
            if (!modal.classList.contains('hidden')) renderBody();
            ui.toast('Rollover undone', 'success', 2200);
          },
        });
      });

      body.querySelectorAll('[data-sd-rollover]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.sdRollover;
          const task = unfinishedToday.find((t) => t.id === id);
          if (!task) return;
          const prevDueDate = task.dueDate;
          store.upsertRecord('Tasks', { id, dueDate: tomorrow });
          unpinMit(id, today);
          renderBody();
          ui.toast('Moved to tomorrow', 'default', 5000, {
            label: 'Undo',
            onClick: () => {
              store.upsertRecord('Tasks', { id, dueDate: prevDueDate });
              if (!modal.classList.contains('hidden')) renderBody();
            },
          });
        });
      });

      // Step 2 bindings
      body.querySelector('#sdQuickTomorrowForm')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = body.querySelector('#sdQuickTomorrowInput');
        const title = input.value.trim();
        if (!title) return;
        const newId = uid('task');
        store.upsertRecord('Tasks', {
          id: newId,
          title,
          dueDate: tomorrow,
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
        if (getMitsForDate(tomorrow).length < MAX_MITS) {
          toggleMitPin(newId, tomorrow, { silent: true });
        }
        renderBody();
      });

      body.querySelectorAll('[data-sd-mit]').forEach((btn) => {
        btn.addEventListener('click', () => {
          toggleMitPin(btn.dataset.sdMit, tomorrow, { silent: true });
          renderBody();
        });
      });

      // Step 3 bindings
      body.querySelectorAll('[data-sd-mood]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = Number(btn.dataset.sdMood);
          draftMood = draftMood === val ? '' : val;
          body.querySelectorAll('[data-sd-mood]').forEach((b) => b.classList.toggle('selected', Number(b.dataset.sdMood) === draftMood));
        });
      });

      body.querySelectorAll('[data-sd-energy]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = Number(btn.dataset.sdEnergy);
          draftEnergy = draftEnergy === val ? '' : val;
          body.querySelectorAll('[data-sd-energy]').forEach((b) => b.classList.toggle('selected', Number(b.dataset.sdEnergy) === draftEnergy));
        });
      });

      body.querySelector('#sdMvdCheckbox')?.addEventListener('change', (e) => {
        draftMvdEnabled = e.target.checked;
        body.querySelector('#sdMvdNoteWrap')?.classList.toggle('hidden', !draftMvdEnabled);
      });

      body.querySelector('#sdMvdNoteInput')?.addEventListener('input', (e) => {
        draftMvdNote = e.target.value;
      });
    };

    renderBody();

    // Wire Complete Shutdown button cleanly (clone to avoid stacking listeners)
    const completeBtn = modal.querySelector('#completeShutdownBtn');
    const freshCompleteBtn = completeBtn.cloneNode(true);
    completeBtn.parentNode.replaceChild(freshCompleteBtn, completeBtn);
    freshCompleteBtn.addEventListener('click', () => {
      const cleanNote = draftMvdNote.trim();

      // Update today's JournalMeta (Mood, Energy, and optional MVD note + tag)
      const latestJournal = store.getActive('JournalMeta').find((j) => j.date === today);
      const shouldUpdateJournal = draftMood !== '' || draftEnergy !== '' || draftMvdEnabled || Boolean(latestJournal);

      if (shouldUpdateJournal) {
        const nextTags = latestJournal
          ? safeJsonArray(latestJournal.tagsJson).map((t) => String(t).trim().replace(/^#/, '')).filter(Boolean)
          : [];
        let nextNotes = latestJournal && latestJournal.notes ? String(latestJournal.notes) : '';

        if (draftMvdEnabled) {
          if (!nextTags.includes('mvd')) nextTags.push('mvd');
          const mvdLine = cleanNote ? `[Minimum Viable Day] ${cleanNote}` : '[Minimum Viable Day]';
          // Replace existing MVD line if re-saved so we never duplicate it
          const lines = nextNotes ? nextNotes.split('\n') : [];
          const existingIdx = lines.findIndex((ln) => ln.trim().startsWith('[Minimum Viable Day]'));
          if (existingIdx !== -1) {
            lines[existingIdx] = mvdLine;
            nextNotes = lines.join('\n');
          } else {
            nextNotes = nextNotes.trim() ? `${nextNotes.trim()}\n\n${mvdLine}` : mvdLine;
          }
        }

        const record = latestJournal
          ? Object.assign({}, latestJournal, {
              mood: draftMood,
              energy: draftEnergy,
              notes: nextNotes,
              tagsJson: JSON.stringify(nextTags),
              deleted: false,
            })
          : {
              id: `journal_${today}`,
              date: today,
              mood: draftMood,
              energy: draftEnergy,
              wins: '',
              gratitude: '',
              reflection: '',
              notes: nextNotes,
              tagsJson: JSON.stringify(nextTags),
              photoDriveUrl: '',
              docId: '',
              deleted: false,
            };
        store.upsertRecord('JournalMeta', record);
      }

      // Persist local MVD + closedAt status
      const mvdLogs = readMvdLogs();
      mvdLogs[today] = {
        enabled: draftMvdEnabled,
        note: draftMvdEnabled ? cleanNote : '',
        closedAt: nowIso(),
      };
      writeJson(KEYS.MVD, mvdLogs);

      modal.classList.add('hidden');
      ui.renderCurrentView();
      ui.toast('Day closed — sleep well', 'success', 3200);
    });

    modal.classList.remove('hidden');
  }

  // --------------------------------------------------------------------------
  // RETROACTIVE HABIT LOGGING & DATE SELECTOR (No Code.gs / schema changes)
  // --------------------------------------------------------------------------
  const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
  let selectedHabitDate = null;

  function getTodayBaghdadIso() {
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
      // Fallback to local date if Intl timezone fails
    }
    return toDateStr();
  }

  function getSelectedHabitDate() {
    const todayIso = getTodayBaghdadIso();
    if (!selectedHabitDate || !/^\d{4}-\d{2}-\d{2}$/.test(selectedHabitDate) || selectedHabitDate > todayIso) {
      selectedHabitDate = todayIso;
    }
    return selectedHabitDate;
  }

  function findActiveHabitLog(habitId, dateStr) {
    const logs = (window.LifeOS.getState().HabitLogs || []);
    return logs.find((l) => !l.deleted && l.habitId === habitId && l.date === dateStr) || null;
  }

  function writeRetroHabitLog(habit, dateStr, rawValue) {
    const isNumeric = habit.type === 'numeric';
    const target = Math.max(0.01, Number(habit.targetValue) || 1);
    const cleanVal = isNumeric ? Math.max(0, Math.round((Number(rawValue) || 0) * 100) / 100) : (rawValue ? 1 : 0);
    const completed = isNumeric ? cleanVal >= target : cleanVal >= 1;
    const existing = findActiveHabitLog(habit.id, dateStr);
    const logId = existing ? existing.id : `${habit.id}_${dateStr}`;
    const stamp = new Date().toISOString();

    store.upsertRecord('HabitLogs', {
      id: logId,
      habitId: habit.id,
      date: dateStr,
      value: cleanVal,
      completed,
      updatedAt: stamp,
    });
    if (typeof store.markDirty === 'function') {
      store.markDirty('HabitLogs', logId);
    }
  }

  function clearRetroHabitLog(habit, dateStr) {
    const existing = findActiveHabitLog(habit.id, dateStr);
    const logId = existing ? existing.id : `${habit.id}_${dateStr}`;
    const stamp = new Date().toISOString();

    store.upsertRecord('HabitLogs', {
      id: logId,
      habitId: habit.id,
      date: dateStr,
      value: 0,
      completed: false,
      updatedAt: stamp,
    });
    if (typeof store.markDirty === 'function') {
      store.markDirty('HabitLogs', logId);
    }
  }

  function computeHabitStreakActive(habit, todayIso) {
    const schedule = new Set(store.getHabitScheduleDays(habit));
    const logMap = new Map();
    (window.LifeOS.getState().HabitLogs || []).forEach((l) => {
      if (!l.deleted && l.habitId === habit.id) {
        logMap.set(l.date, l);
      }
    });

    let streak = 0;
    for (let offset = 0; offset < 366; offset++) {
      const ds = addDays(todayIso, -offset);
      const dow = parseLocalDate(ds).getDay();
      if (!schedule.has(dow)) continue;
      const log = logMap.get(ds);
      if (log && log.completed) {
        streak++;
      } else if (offset === 0) {
        continue;
      } else {
        break;
      }
    }
    return streak;
  }

  function formatPillDayLabel(dateStr, todayIso) {
    if (dateStr === todayIso) return 'Today';
    if (dateStr === addDays(todayIso, -1)) return 'Yesterday';
    const d = parseLocalDate(dateStr);
    return `${WEEKDAY_SHORT[d.getDay()]} ${d.getDate()}`;
  }

  function renderRetroHabitCardHtml(h, logDate, todayIso) {
    const isPastDate = logDate < todayIso;
    const log = findActiveHabitLog(h.id, logDate);
    const isNumeric = h.type === 'numeric';
    const target = Number(h.targetValue) || 1;
    const val = log ? Number(log.value) || 0 : 0;
    const done = Boolean(log && log.completed);
    const hasLoggedValue = Boolean(done || val > 0);
    const pct = isNumeric ? Math.min(100, Math.round((val / target) * 100)) : (done ? 100 : 0);
    const sched = store.getHabitScheduleDays(h);
    const isDateScheduled = store.isHabitScheduledOn(h, logDate);
    const streak = computeHabitStreakActive(h, todayIso);
    const isNmt = !isPastDate && isNeverMissTwice(h, todayIso);
    const color = safeColor(h.color, '#0f766e');
    const unit = h.unit ? ` ${escapeHtml(h.unit)}` : '';
    const goal = store.getMandalaGoalLabel(h.mandalaGoalId);
    const flameIcon = (ui.icons && ui.icons.flame) || '';
    const checkIcon = (ui.icons && ui.icons.check) || '';

    let cellsHtml = '';
    for (let i = 29; i >= 0; i--) {
      const ds = addDays(todayIso, -i);
      const dLog = findActiveHabitLog(h.id, ds);
      const scheduled = store.isHabitScheduledOn(h, ds);
      const isDone = Boolean(dLog && dLog.completed);
      let cls = '';
      if (isDone) cls = 'done';
      else if (!scheduled) cls = 'rest';
      if (ds === logDate) cls += ' selected-day';
      cellsHtml += `<div class="heat-cell ${cls}" title="${escapeHtml(ds)}${isDone ? ' • Done' : (scheduled ? ' • Missed' : ' • Rest')}"></div>`;
    }

    const editLabel = isPastDate ? `Log ${logDate}` : '';
    const goalShort = goal ? (goal.title || '').trim() : '';

    return `
      <div class="card habit-full-card habit-row-compact${isPastDate ? ' habit-retro-card' : ''}" style="--habit-color:${escapeHtml(color)}" data-habit-card="${escapeHtml(h.id)}">
        <!-- Row 1: Dot + Title | Inline Control + Edit -->
        <div class="hb-r1">
          <div class="hb-r1-title">
            <span class="hb-color-dot" style="background:${escapeHtml(color)}" aria-hidden="true"></span>
            <span class="habit-name habit-name-compact rtl-safe bidi-auto" dir="auto">${escapeHtml(h.title)}</span>
          </div>
          <div class="hb-r1-actions">
            ${isNumeric ? `
              <div class="hb-inline-stepper">
                <button type="button" class="stepper-btn hb-step-btn" data-retro-dec="${escapeHtml(h.id)}" aria-label="Decrease ${escapeHtml(h.title)}">−</button>
                <input id="hNum_${escapeHtml(h.id)}" type="number" min="0" step="any" inputmode="decimal" class="input hb-step-input tabular" value="${val}" data-retro-num-input="${escapeHtml(h.id)}" aria-label="Value for ${escapeHtml(h.title)} on ${escapeHtml(logDate)}" />
                <button type="button" class="stepper-btn hb-step-btn" data-retro-inc="${escapeHtml(h.id)}" aria-label="Increase ${escapeHtml(h.title)}">+</button>
              </div>
            ` : `
              <button type="button" class="habit-toggle-btn hb-toggle-inline${done ? ' done' : ''}" data-retro-toggle="${escapeHtml(h.id)}" aria-label="${done ? 'Completed' : 'Mark done'} ${escapeHtml(h.title)}${editLabel ? ' ' + escapeHtml(editLabel) : ''}">
                ${done ? `${checkIcon}<span>Done</span>` : '<span>Mark Done</span>'}
              </button>
            `}
            <button type="button" class="icon-btn sm hb-edit-btn" data-edit-habit="${escapeHtml(h.id)}" aria-label="Edit habit" title="Edit habit">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>
            </button>
          </div>
        </div>

        <!-- Row 2: Single Quiet Meta Line -->
        <div class="hb-r2 tabular">
          <div class="hb-r2-info">
            <span>${isNumeric ? `${val}/${target}${unit}` : (done ? 'Completed' : 'Not logged')}</span>
            <span class="hb-sep" aria-hidden="true">·</span>
            <span>${streak}d streak</span>
            ${!isDateScheduled ? `<span class="hb-sep" aria-hidden="true">·</span><span>Rest day</span>` : ''}
            ${goalShort ? `<span class="hb-sep" aria-hidden="true">·</span><span class="hb-tag rtl-safe bidi-auto" dir="auto">${escapeHtml(goalShort)}</span>` : ''}
            ${isNmt ? `<span class="hb-sep" aria-hidden="true">·</span><span class="hb-nmt-text">Don't miss twice</span>` : ''}
          </div>
          ${isPastDate && hasLoggedValue ? `<button type="button" class="hb-clear-link" data-retro-clear="${escapeHtml(h.id)}" aria-label="Clear log for ${escapeHtml(h.title)} on ${escapeHtml(logDate)}">Clear</button>` : ''}
        </div>

        <!-- Row 3: Weekday Schedule + Aligned 30-Day Heatmap -->
        <div class="hb-r3">
          <div class="habit-days-pills habit-days-compact" aria-label="Schedule days">
            ${WEEKDAY_ORDER.map((d) => `<span class="day-pill day-pill-compact${sched.includes(d) ? ' on' : ''}">${WEEKDAY_SHORT[d].charAt(0)}</span>`).join('')}
          </div>
          <div class="heatmap-30 heatmap-compact" title="Last 30 days">${cellsHtml}</div>
        </div>
      </div>
    `;
  }

  function renderHabitsViewWithRetro() {
    const container = document.getElementById('view-habits');
    if (!container) return;

    const todayIso = getTodayBaghdadIso();
    const logDate = getSelectedHabitDate();
    const isPastDate = logDate < todayIso;

    const habits = store.getActive('Habits');
    const scheduledOnLogDate = habits.filter((h) => store.isHabitScheduledOn(h, logDate));
    const doneOnLogDate = scheduledOnLogDate.filter((h) => Boolean(findActiveHabitLog(h.id, logDate)?.completed)).length;
    const streaks = habits.map((h) => computeHabitStreakActive(h, todayIso));
    const bestStreak = streaks.length > 0 ? Math.max(...streaks) : 0;
    const nmtCount = habits.filter((h) => isNeverMissTwice(h, todayIso)).length;

    // Single deduplicated 7-day strip: Today, Yesterday, then rolling past 5 days
    const datePills = [];
    for (let i = 0; i < 7; i++) {
      const ds = addDays(todayIso, -i);
      const schedCount = habits.filter((h) => store.isHabitScheduledOn(h, ds)).length;
      const doneCount = habits.filter((h) => store.isHabitScheduledOn(h, ds) && Boolean(findActiveHabitLog(h.id, ds)?.completed)).length;
      const ratio = schedCount > 0 ? doneCount / schedCount : 0;
      const dotCls = schedCount === 0 ? '' : (ratio >= 1 ? 'full' : (ratio > 0 ? 'partial' : ''));
      const label = i === 0 ? 'Today' : (i === 1 ? 'Yesterday' : `${WEEKDAY_SHORT[parseLocalDate(ds).getDay()]} ${parseLocalDate(ds).getDate()}`);
      datePills.push({ ds, label, dotCls });
    }

    container.innerHTML = `
      <div class="view-header">
        <div>
          <h1>Habits</h1>
          <p class="view-header-sub">Flexible weekly schedules, retroactive backfill &amp; 30-day heatmaps</p>
        </div>
        <div class="view-header-actions">
          <button type="button" class="btn btn-primary" id="newHabitBtn">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 5v14M5 12h14"/></svg>
            New Habit
          </button>
        </div>
      </div>

      <!-- Single Deduplicated Date Selector Bar -->
      <section class="habit-date-bar" aria-label="Select habit log date">
        <div class="habit-date-week-strip" role="group" aria-label="Quick date selection">
          ${datePills.map((d) => `
            <button type="button" class="habit-day-chip tabular${logDate === d.ds ? ' active' : ''}" data-habit-date="${d.ds}" aria-pressed="${logDate === d.ds ? 'true' : 'false'}" title="${d.ds}">
              <span>${escapeHtml(d.label)}</span>
              ${d.dotCls ? `<span class="habit-day-dot ${d.dotCls}" aria-hidden="true"></span>` : ''}
            </button>
          `).join('')}
        </div>
        <div class="habit-date-picker-wrap">
          <label for="habitLogDateInput" class="sr-only">Choose habit log date</label>
          <input id="habitLogDateInput" type="date" class="input habit-date-input tabular" max="${todayIso}" value="${logDate}" />
        </div>
      </section>

      ${isPastDate ? `
        <div class="habit-backfill-banner" role="status">
          <div class="habit-backfill-copy">
            <strong>Logging for <span class="tabular">${escapeHtml(logDate)}</span></strong>
            <span>Editing a past day — sound and pop animations are muted.</span>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="habitBackTodayBtn">Back to Today</button>
        </div>
      ` : ''}

      ${habits.length > 0 ? `
        <div class="habits-streak-strip" aria-label="Habit streak summary">
          <div class="hs-stat">
            <span class="hs-label">${isPastDate ? escapeHtml(logDate) : 'Today'}</span>
            <span class="hs-val tabular">${doneOnLogDate}/${scheduledOnLogDate.length}</span>
          </div>
          <div class="hs-stat">
            <span class="hs-label">Best Active Streak</span>
            <span class="hs-val tabular">${bestStreak}d</span>
          </div>
          <div class="hs-stat">
            <span class="hs-label">Rest Days Protected</span>
            <span class="hs-val tabular">${Math.max(0, habits.length - scheduledOnLogDate.length)}</span>
          </div>
          <div class="hs-stat">
            <span class="hs-label">Don't Miss Twice</span>
            <span class="hs-val tabular${nmtCount > 0 ? ' hs-val-muted-warn' : ''}">${nmtCount}</span>
          </div>
        </div>
      ` : ''}

      ${habits.length > 0
        ? `<div class="habits-full-grid">${habits.map((h) => renderRetroHabitCardHtml(h, logDate, todayIso)).join('')}</div>`
        : `<div class="card empty-state" style="padding:48px 24px;">
            <div class="empty-state-icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg></div>
            <h3>No habits tracked yet</h3>
            <p>Create boolean check-ins or numeric targets (e.g., 8 glasses, 45 mins) with custom rest days that protect your streak.</p>
            <button type="button" class="btn btn-primary" id="emptyNewHabitBtn">Create First Habit</button>
          </div>`}
    `;

    // Date navigation handlers
    const selectDate = (ds) => {
      if (!ds || !/^\d{4}-\d{2}-\d{2}$/.test(ds)) return;
      selectedHabitDate = ds > todayIso ? todayIso : ds;
      renderHabitsViewWithRetro();
    };

    container.querySelectorAll('[data-habit-date]').forEach((btn) => {
      btn.addEventListener('click', () => selectDate(btn.dataset.habitDate));
    });
    container.querySelector('#habitLogDateInput')?.addEventListener('change', (e) => {
      selectDate(e.target.value);
    });
    container.querySelector('#habitBackTodayBtn')?.addEventListener('click', () => selectDate(todayIso));

    container.querySelector('#newHabitBtn')?.addEventListener('click', () => ui.openHabitModal());
    container.querySelector('#emptyNewHabitBtn')?.addEventListener('click', () => ui.openHabitModal());

    const maybeTriggerFx = (habitId, selector, attr) => {
      // Never play sound or pop animation for retroactive past-date edits
      if (logDate !== todayIso) return;
      const fresh = Array.from(container.querySelectorAll(selector))
        .find((el) => el.getAttribute(attr) === habitId);
      if (fresh) window.LifeOSCompletionFX?.trigger(fresh, 'habit');
      else window.LifeOSCompletionFX?.play('habit');
    };

    container.querySelectorAll('[data-retro-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const habitId = btn.dataset.retroToggle;
        const habit = (window.LifeOS.getState().Habits || []).find((h) => h.id === habitId);
        if (!habit) return;
        const existing = findActiveHabitLog(habit.id, logDate);
        const wasDone = Boolean(existing && existing.completed);
        writeRetroHabitLog(habit, logDate, !wasDone);
        if (!wasDone) maybeTriggerFx(habitId, '[data-retro-toggle]', 'data-retro-toggle');
      });
    });

    container.querySelectorAll('[data-retro-inc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const habitId = btn.dataset.retroInc;
        const habit = (window.LifeOS.getState().Habits || []).find((h) => h.id === habitId);
        if (!habit) return;
        const existing = findActiveHabitLog(habit.id, logDate);
        const wasDone = Boolean(existing && existing.completed);
        const cur = existing ? Number(existing.value) || 0 : 0;
        const target = Number(habit.targetValue) || 1;
        const step = target < 3 ? 0.5 : 1;
        const nextVal = Math.round((cur + step) * 100) / 100;
        writeRetroHabitLog(habit, logDate, nextVal);
        if (!wasDone && nextVal >= target) maybeTriggerFx(habitId, '[data-retro-inc]', 'data-retro-inc');
      });
    });

    container.querySelectorAll('[data-retro-dec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const habitId = btn.dataset.retroDec;
        const habit = (window.LifeOS.getState().Habits || []).find((h) => h.id === habitId);
        if (!habit) return;
        const existing = findActiveHabitLog(habit.id, logDate);
        const cur = existing ? Number(existing.value) || 0 : 0;
        const step = Number(habit.targetValue) < 3 ? 0.5 : 1;
        writeRetroHabitLog(habit, logDate, Math.max(0, Math.round((cur - step) * 100) / 100));
      });
    });

    // Auto-save numeric input on change / blur / Enter (no separate Save button needed)
    container.querySelectorAll('[data-retro-num-input]').forEach((input) => {
      const commit = () => {
        const habitId = input.dataset.retroNumInput;
        const habit = (window.LifeOS.getState().Habits || []).find((h) => h.id === habitId);
        if (!habit) return;
        const nextVal = Math.max(0, Math.round((Number(input.value) || 0) * 100) / 100);
        const existing = findActiveHabitLog(habit.id, logDate);
        const prevVal = existing ? Number(existing.value) || 0 : 0;
        if (existing && prevVal === nextVal) return;
        if (!existing && nextVal === 0) return;
        const wasDone = Boolean(existing && existing.completed);
        const target = Number(habit.targetValue) || 1;
        writeRetroHabitLog(habit, logDate, nextVal);
        if (!wasDone && nextVal >= target) maybeTriggerFx(habitId, '[data-retro-num-input]', 'data-retro-num-input');
      };
      input.addEventListener('change', commit);
      input.addEventListener('blur', commit);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          input.blur();
        }
      });
    });

    container.querySelectorAll('[data-retro-clear]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const habitId = btn.dataset.retroClear;
        const habit = (window.LifeOS.getState().Habits || []).find((h) => h.id === habitId);
        if (!habit) return;
        clearRetroHabitLog(habit, logDate);
        ui.toast(`Cleared log for ${logDate}`, 'default', 2200);
      });
    });

    container.querySelectorAll('[data-edit-habit]').forEach((el) => {
      el.addEventListener('click', () => ui.openHabitModal(el.dataset.editHabit));
    });
  }

  ui.registerViewRenderer('habits', renderHabitsViewWithRetro);

  // --------------------------------------------------------------------------
  // PUBLIC API
  // --------------------------------------------------------------------------
  window.LifeOS.discipline = {
    getQ1State,
    saveQ1State,
    renderQ1StripHtml,
    openQ1PickerModal,
    getMitsForDate,
    isMitPinned,
    toggleMitPin,
    isNeverMissTwice,
    getMvdForDate,
    isDayClosed,
    openShutdownModal,
    getSelectedHabitDate,
    setSelectedHabitDate: (ds) => {
      const todayIso = getTodayBaghdadIso();
      if (ds && /^\d{4}-\d{2}-\d{2}$/.test(ds)) {
        selectedHabitDate = ds > todayIso ? todayIso : ds;
        renderHabitsViewWithRetro();
      }
    },
    writeRetroHabitLog,
    clearRetroHabitLog,
  };

  // Re-render current view once Discipline Mode finishes loading so Today
  // picks up the Q1 strip, MIT pins, Close Day button, and NMT badges immediately,
  // and Habits picks up the retroactive date selector immediately.
  if (typeof ui.renderCurrentView === 'function') {
    ui.renderCurrentView();
  }
})();
