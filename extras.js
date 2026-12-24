/**
 * ============================================================================
 * 2027 Life OS v2.0 — Focus Timer, Command Palette & Mobile FAB (Phase B)
 * 1. Focus Timer:
 *    - Mounts presets (25m / 50m / 90m / custom) into #todayFocusSlot
 *    - Starts from any task's [data-focus-task] play button (delegated)
 *    - Persistent floating pill in #focusPillRoot (wall-clock accurate)
 *    - Offline 2-note Web Audio API chime on completion
 *    - Logs sessions to localStorage (`lifeos_2027_focus_sessions`)
 * 2. Global Command Palette & Mobile Quick-Capture FAB:
 *    - Opens via Ctrl/Cmd+K, #sidebarCmdBtn, or #mobileQuickFab
 *    - Instant search across Tasks, Mandala goals, Habits, Journal entries
 *    - Quick actions & view navigation with full keyboard support
 * ============================================================================
 */
(() => {
  'use strict';

  const { store, sync, ui, utils } = window.LifeOS;
  const { escapeHtml, safeColor, uid, nowIso, toDateStr, safeJsonArray } = utils;

  const SESSIONS_KEY = 'lifeos_2027_focus_sessions';
  const ACTIVE_TIMER_KEY = 'lifeos_2027_focus_active';
  const BASE_TITLE = '2027 Life OS';

  // ==========================================================================
  // 1. FOCUS TIMER (Floating Pill + Offline Web Audio Chime)
  // ==========================================================================
  let timer = loadActiveTimer();
  let tickInterval = null;

  function loadActiveTimer() {
    try {
      const raw = localStorage.getItem(ACTIVE_TIMER_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.status) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function saveActiveTimer() {
    try {
      if (!timer) localStorage.removeItem(ACTIVE_TIMER_KEY);
      else localStorage.setItem(ACTIVE_TIMER_KEY, JSON.stringify(timer));
    } catch {}
  }

  function readSessions() {
    try {
      const raw = localStorage.getItem(SESSIONS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function logSession(entry) {
    const sessions = readSessions();
    sessions.push({
      id: uid('foc'),
      taskId: entry.taskId || '',
      title: entry.title || 'Focus Session',
      minutes: Math.max(1, Math.round(Number(entry.minutes) || 25)),
      date: toDateStr(),
      completedAt: nowIso(),
    });
    try {
      localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
    } catch {}
    window.dispatchEvent(new CustomEvent('lifeos:focus-session-logged'));
  }

  function formatMMSS(totalSec) {
    const safe = Math.max(0, Math.ceil(totalSec));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  /** Synthesizes a pleasant, gentle 2-note chime (E5 -> B5) offline via Web Audio API. */
  function playChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const now = ctx.currentTime;
      const notes = [
        { freq: 659.25, start: 0,    dur: 0.55 }, // E5
        { freq: 987.77, start: 0.22, dur: 0.75 }, // B5
      ];
      notes.forEach((n) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(n.freq, now + n.start);
        gain.gain.setValueAtTime(0.0001, now + n.start);
        gain.gain.exponentialRampToValueAtTime(0.16, now + n.start + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + n.start);
        osc.stop(now + n.start + n.dur + 0.05);
      });
      setTimeout(() => {
        try { ctx.close(); } catch {}
      }, 1500);
    } catch {
      // Ignore if audio context is unavailable or blocked by browser autoplay policy
    }
  }

  function getRemainingSec() {
    if (!timer) return 0;
    if (timer.status === 'running') {
      return Math.max(0, (timer.endTimeMs - Date.now()) / 1000);
    }
    return Math.max(0, Number(timer.remainingSec) || 0);
  }

  function startTimer(minutes, taskId = '', title = 'Focus Session') {
    const cleanMin = Math.min(240, Math.max(1, Number(minutes) || 25));
    const sec = cleanMin * 60;
    timer = {
      status: 'running',
      taskId: taskId || '',
      title: title || 'Focus Session',
      plannedMinutes: cleanMin,
      remainingSec: sec,
      endTimeMs: Date.now() + sec * 1000,
    };
    saveActiveTimer();
    ensureTickLoop();
    renderFocusPill();
    ui.toast(`Focus started: ${cleanMin}m — ${timer.title}`, 'success', 2400);
  }

  function togglePause() {
    if (!timer) return;
    if (timer.status === 'running') {
      timer.remainingSec = getRemainingSec();
      timer.endTimeMs = 0;
      timer.status = 'paused';
      document.title = BASE_TITLE;
    } else {
      timer.endTimeMs = Date.now() + (Number(timer.remainingSec) || 0) * 1000;
      timer.status = 'running';
    }
    saveActiveTimer();
    renderFocusPill();
  }

  function addFiveMinutes() {
    if (!timer) return;
    const addSec = 300;
    timer.plannedMinutes = (Number(timer.plannedMinutes) || 0) + 5;
    if (timer.status === 'running') {
      timer.endTimeMs += addSec * 1000;
    } else {
      timer.remainingSec = (Number(timer.remainingSec) || 0) + addSec;
    }
    saveActiveTimer();
    renderFocusPill();
  }

  function stopTimer() {
    if (!timer) return;
    timer = null;
    saveActiveTimer();
    stopTickLoop();
    document.title = BASE_TITLE;
    renderFocusPill();
  }

  function completeTimer() {
    if (!timer) return;
    const finished = timer;
    timer = null;
    saveActiveTimer();
    stopTickLoop();
    document.title = BASE_TITLE;
    renderFocusPill();

    playChime();
    logSession({
      taskId: finished.taskId,
      title: finished.title,
      minutes: finished.plannedMinutes,
    });

    const linkedTask = finished.taskId
      ? window.LifeOS.getState().Tasks.find((t) => t.id === finished.taskId && !t.deleted && !t.completed)
      : null;

    if (linkedTask) {
      ui.toast(`Focus complete (${finished.plannedMinutes}m): ${finished.title}`, 'success', 6500, {
        label: 'Mark Done',
        onClick: () => store.toggleTaskComplete(linkedTask.id),
      });
    } else {
      ui.toast(`Focus complete (${finished.plannedMinutes}m logged)`, 'success', 4500);
    }
  }

  function ensureTickLoop() {
    if (tickInterval) return;
    tickInterval = setInterval(() => {
      if (!timer) {
        stopTickLoop();
        return;
      }
      if (timer.status !== 'running') return;
      const rem = getRemainingSec();
      if (rem <= 0) {
        completeTimer();
        return;
      }
      const timeEl = document.getElementById('focusPillTime');
      if (timeEl) timeEl.textContent = formatMMSS(rem);
      document.title = `${formatMMSS(rem)} • Focus — ${BASE_TITLE}`;
    }, 500);
  }

  function stopTickLoop() {
    if (tickInterval) {
      clearInterval(tickInterval);
      tickInterval = null;
    }
  }

  function renderFocusPill() {
    const root = document.getElementById('focusPillRoot');
    if (!root) return;
    if (!timer) {
      root.innerHTML = '';
      return;
    }

    const rem = getRemainingSec();
    if (timer.status === 'running' && rem <= 0) {
      completeTimer();
      return;
    }
    const isPaused = timer.status === 'paused';

    root.innerHTML = `
      <div class="focus-pill${isPaused ? ' paused' : ''}" role="region" aria-label="Focus timer">
        <span class="focus-pill-dot" aria-hidden="true"></span>
        <div class="focus-pill-info">
          <span class="focus-pill-title" title="${escapeHtml(timer.title)}">${escapeHtml(timer.title)}</span>
          <span class="focus-pill-time tabular" id="focusPillTime">${formatMMSS(rem)}</span>
        </div>
        <div class="focus-pill-actions">
          <button type="button" class="focus-pill-btn" id="focusPillPauseBtn" aria-label="${isPaused ? 'Resume timer' : 'Pause timer'}" title="${isPaused ? 'Resume' : 'Pause'}">
            ${isPaused
              ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>'
              : '<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>'}
          </button>
          <button type="button" class="focus-pill-btn" id="focusPillPlus5Btn" title="Add 5 minutes">+5m</button>
          <button type="button" class="focus-pill-btn stop" id="focusPillStopBtn" aria-label="Stop timer" title="Stop">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>
          </button>
        </div>
      </div>
    `;

    root.querySelector('#focusPillPauseBtn')?.addEventListener('click', togglePause);
    root.querySelector('#focusPillPlus5Btn')?.addEventListener('click', addFiveMinutes);
    root.querySelector('#focusPillStopBtn')?.addEventListener('click', stopTimer);

    if (timer.status === 'running') {
      document.title = `${formatMMSS(rem)} • Focus — ${BASE_TITLE}`;
    }
  }

  /** Renders the compact preset bar inside #todayFocusSlot without editing app.js. */
  function hydrateTodayFocusSlot() {
    const slot = document.getElementById('todayFocusSlot');
    if (!slot || slot.dataset.hydrated === '1') return;
    slot.dataset.hydrated = '1';

    slot.innerHTML = `
      <div class="today-focus-bar">
        <span class="today-focus-label">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          Focus Session
        </span>
        <div class="today-focus-presets">
          <button type="button" class="focus-preset-btn" data-focus-preset="25">25m</button>
          <button type="button" class="focus-preset-btn" data-focus-preset="50">50m</button>
          <button type="button" class="focus-preset-btn" data-focus-preset="90">90m</button>
          <form id="customFocusForm" style="display:inline-flex;align-items:center;gap:4px;">
            <input id="customFocusInput" type="number" min="1" max="240" placeholder="Min" aria-label="Custom focus minutes" class="input tabular" style="width:68px;min-height:34px;padding:4px 8px;font-size:13px;" />
            <button type="submit" class="focus-preset-btn">Go</button>
          </form>
        </div>
      </div>
    `;

    slot.querySelectorAll('[data-focus-preset]').forEach((btn) => {
      btn.addEventListener('click', () => startTimer(Number(btn.dataset.focusPreset), '', 'Deep Focus'));
    });
    slot.querySelector('#customFocusForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = slot.querySelector('#customFocusInput');
      const mins = Number(inp.value);
      if (!mins || mins < 1) {
        inp.focus();
        return;
      }
      inp.value = '';
      startTimer(mins, '', 'Custom Focus');
    });
  }

  // Observe #view-today so #todayFocusSlot always re-hydrates after Today re-renders
  function observeTodaySlot() {
    const todaySection = document.getElementById('view-today');
    if (!todaySection) return;
    hydrateTodayFocusSlot();
    const observer = new MutationObserver(() => hydrateTodayFocusSlot());
    observer.observe(todaySection, { childList: true, subtree: true });
  }

  // Delegated listener for play/focus button on any task row (Today, Tasks, etc.)
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-focus-task]');
    if (!btn) return;
    e.stopPropagation();
    const taskId = btn.dataset.focusTask;
    const task = window.LifeOS.getState().Tasks.find((t) => t.id === taskId);
    if (!task) return;
    startTimer(25, task.id, task.title);
  });

  // ==========================================================================
  // 2. GLOBAL COMMAND PALETTE (Ctrl/Cmd + K, #sidebarCmdBtn, #mobileQuickFab)
  // ==========================================================================
  let cmdOpen = false;
  let cmdQuery = '';
  let cmdItems = [];
  let cmdActiveIdx = 0;
  let cmdPrevFocus = null;

  const THEME_NEXT = { light: 'Dark', dark: 'Sepia', sepia: 'Light' };

  function buildCommandItems(query) {
    const q = query.trim().toLowerCase();
    const items = [];

    const push = (group, item) => {
      const hay = `${item.title} ${item.meta || ''} ${item.keywords || ''}`.toLowerCase();
      if (!q || hay.includes(q)) {
        items.push(Object.assign({ group }, item));
      }
    };

    // Quick Actions
    push('Quick Actions', {
      title: 'New Task',
      meta: 'Create',
      keywords: 'add todo task',
      icon: '<path d="M12 5v14M5 12h14"/>',
      run: () => ui.openTaskModal(null, { dueDate: toDateStr() }),
    });
    push('Quick Actions', {
      title: 'New Habit',
      meta: 'Create',
      keywords: 'add streak routine habit',
      icon: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
      run: () => ui.openHabitModal(),
    });
    push('Quick Actions', {
      title: 'New Event',
      meta: 'Calendar',
      keywords: 'add meeting schedule event',
      icon: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
      run: () => window.LifeOS.calendar?.openEventModal(null, { date: toDateStr() }),
    });
    push('Quick Actions', {
      title: 'Add Book',
      meta: '52 Books',
      keywords: 'read reading library book',
      icon: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
      run: () => window.LifeOS.books?.openBookModal(null, { status: 'reading' }),
    });
    push('Quick Actions', {
      title: 'Start 25m Focus',
      meta: 'Timer',
      keywords: 'pomodoro timer deep work focus',
      icon: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
      run: () => startTimer(25, '', 'Deep Focus'),
    });
    push('Quick Actions', {
      title: "Open Today's Journal",
      meta: 'Journal',
      keywords: 'write entry mood reflection',
      icon: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>',
      run: () => {
        window.LifeOS.selectedJournalDate = toDateStr();
        ui.navigateTo('journal');
      },
    });
    const curTheme = ui.getTheme ? ui.getTheme() : 'light';
    push('Quick Actions', {
      title: `Switch Theme → ${THEME_NEXT[curTheme] || 'Next'}`,
      meta: curTheme,
      keywords: 'dark light sepia mode theme',
      icon: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2m-7.07-14.07 1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2m-14.07 7.07-1.41 1.41m14.14-14.14-1.41 1.41"/>',
      run: () => {
        const next = ui.toggleTheme();
        ui.toast(`Theme: ${next.charAt(0).toUpperCase() + next.slice(1)}`, 'default', 1800);
      },
    });
    push('Quick Actions', {
      title: 'Sync Now',
      meta: 'Workspace',
      keywords: 'refresh backup sheets drive sync',
      icon: '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>',
      run: () => sync.syncNow(),
    });
    push('Quick Actions', {
      title: 'Close Day (Evening Shutdown)',
      meta: 'Discipline',
      keywords: 'shutdown close day rollover mit mvd evening',
      icon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
      run: () => window.LifeOS.discipline?.openShutdownModal(),
    });
    push('Quick Actions', {
      title: 'Edit Q1 Non-Negotiables',
      meta: 'Discipline',
      keywords: 'q1 sprint goals non-negotiables pin mandala',
      icon: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
      run: () => window.LifeOS.discipline?.openQ1PickerModal(),
    });
    push('Quick Actions', {
      title: 'AI Brain Dump',
      meta: 'Gemini',
      keywords: 'ai gemini brain dump sort dictate voice arabic capture',
      icon: '<path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/>',
      run: () => window.LifeOS.brainDump?.openModal(),
    });

    // Navigation Views
    const views = [
      ['today', 'Today', 'Command Center'],
      ['tasks', 'Tasks', 'View'],
      ['habits', 'Habits', 'View'],
      ['mandala', 'Mandala Chart', 'View'],
      ['calendar', 'Calendar', 'View'],
      ['journal', 'Journal', 'View'],
      ['vision', 'Vision Board', 'View'],
      ['books', '52 Books', 'Reading Challenge'],
      ['review', 'Review', 'Weekly & Monthly'],
    ];
    views.forEach(([id, label, meta]) => {
      push('Go To', {
        title: label,
        meta,
        keywords: `nav open view ${id}`,
        icon: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
        run: () => ui.navigateTo(id),
      });
    });

    // Instant Search across records (show results only when typing, to keep palette crisp)
    if (q) {
      const tasks = store.getActive('Tasks').slice(0, 80);
      tasks.forEach((t) => {
        push('Tasks', {
          title: t.title,
          meta: t.completed ? 'Done' : (t.dueDate || 'Task'),
          keywords: `${t.priority || ''} ${t.dueDate || ''}`,
          icon: t.completed
            ? '<path d="m9 11 3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>'
            : '<rect width="18" height="18" x="3" y="3" rx="3"/>',
          run: () => ui.openTaskModal(t.id),
        });
      });

      const books = store.getActive('Books');
      books.forEach((b) => {
        const wk = Number(b.weekNum) >= 1 ? `W${String(b.weekNum).padStart(2, '0')}` : 'Book';
        push('Books', {
          title: b.title || 'Untitled Book',
          meta: b.author ? `${b.author} · ${wk}` : wk,
          keywords: `${b.author || ''} ${b.status || ''} book reading`,
          icon: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
          run: () => {
            ui.navigateTo('books');
            setTimeout(() => window.LifeOS.books?.openBookModal(b.id), 40);
          },
        });
      });

      const mandala = window.LifeOS.getState().Mandala || [];
      mandala.forEach((c) => {
        if (!c.title || !c.title.trim()) return;
        push('Mandala Goals', {
          title: c.title,
          meta: `${Number(c.progressPct) || 0}%`,
          keywords: `${c.type || ''} ${c.cellId || ''}`,
          dot: safeColor(c.color, '#059669'),
          run: () => {
            ui.navigateTo('mandala');
            setTimeout(() => window.LifeOS.mandala?.openMandalaDrawer(c.cellId), 40);
          },
        });
      });

      const habits = store.getActive('Habits');
      habits.forEach((h) => {
        push('Habits', {
          title: h.title,
          meta: h.type === 'numeric' ? `${h.targetValue} ${h.unit || ''}`.trim() : 'Daily',
          keywords: 'habit routine streak',
          dot: safeColor(h.color, '#059669'),
          run: () => {
            ui.navigateTo('habits');
            setTimeout(() => ui.openHabitModal(h.id), 40);
          },
        });
      });

      const journals = store.getActive('JournalMeta')
        .slice()
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      journals.forEach((j) => {
        const snippet = (j.wins || j.reflection || j.gratitude || j.notes || '').trim();
        const tags = safeJsonArray(j.tagsJson).join(' ');
        const hay = `${j.date} ${snippet} ${tags}`.toLowerCase();
        if (!hay.includes(q)) return;
        items.push({
          group: 'Journal Entries',
          title: `${j.date}${snippet ? ' — ' + snippet.slice(0, 56) : ''}`,
          meta: j.mood ? `Mood ${j.mood}/5` : 'Entry',
          icon: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>',
          run: () => {
            window.LifeOS.selectedJournalDate = j.date;
            ui.navigateTo('journal');
          },
        });
      });
    }

    return items.slice(0, 40);
  }

  function renderCmdResults(root) {
    const resultsEl = root.querySelector('#cmdResults');
    if (!resultsEl) return;

    cmdItems = buildCommandItems(cmdQuery);
    if (cmdActiveIdx >= cmdItems.length) cmdActiveIdx = 0;

    if (cmdItems.length === 0) {
      resultsEl.innerHTML = `<div class="cmd-empty">No matches for “${escapeHtml(cmdQuery)}”.</div>`;
      return;
    }

    let lastGroup = '';
    let html = '';
    cmdItems.forEach((item, idx) => {
      if (item.group !== lastGroup) {
        lastGroup = item.group;
        html += `<div class="cmd-group-label">${escapeHtml(lastGroup)}</div>`;
      }
      const leading = item.dot
        ? `<span class="chip-dot" style="background:${escapeHtml(item.dot)};width:9px;height:9px;"></span>`
        : `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color:var(--text-muted);">${item.icon}</svg>`;

      html += `
        <button type="button" class="cmd-item${idx === cmdActiveIdx ? ' active' : ''}" data-cmd-idx="${idx}">
          <span class="cmd-item-left">
            ${leading}
            <span class="cmd-item-title">${escapeHtml(item.title)}</span>
          </span>
          ${item.meta ? `<span class="cmd-item-meta tabular">${escapeHtml(item.meta)}</span>` : ''}
        </button>
      `;
    });

    resultsEl.innerHTML = html;
    resultsEl.querySelectorAll('[data-cmd-idx]').forEach((btn) => {
      btn.addEventListener('click', () => executeCmdItem(Number(btn.dataset.cmdIdx)));
      btn.addEventListener('mousemove', () => {
        const idx = Number(btn.dataset.cmdIdx);
        if (idx === cmdActiveIdx) return;
        cmdActiveIdx = idx;
        resultsEl.querySelectorAll('.cmd-item').forEach((el, i) => el.classList.toggle('active', i === cmdActiveIdx));
      });
    });
  }

  function executeCmdItem(idx) {
    const item = cmdItems[idx];
    if (!item) return;
    closeCmdPalette();
    item.run();
  }

  function openCmdPalette() {
    const root = document.getElementById('cmdPaletteRoot');
    if (!root) return;
    if (cmdOpen) {
      root.querySelector('#cmdInput')?.focus();
      return;
    }
    cmdOpen = true;
    cmdQuery = '';
    cmdActiveIdx = 0;
    cmdPrevFocus = document.activeElement;

    root.innerHTML = `
      <div class="cmd-backdrop" id="cmdBackdrop" role="dialog" aria-modal="true" aria-label="Command palette">
        <div class="cmd-palette">
          <div class="cmd-input-wrap">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
            <input type="text" id="cmdInput" class="cmd-input" placeholder="Search tasks, goals, habits, journal… or run an action" autocomplete="off" />
            <kbd class="cmd-kbd">ESC</kbd>
          </div>
          <div class="cmd-results" id="cmdResults"></div>
        </div>
      </div>
    `;

    renderCmdResults(root);

    const backdrop = root.querySelector('#cmdBackdrop');
    const input = root.querySelector('#cmdInput');

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeCmdPalette();
    });

    input.addEventListener('input', (e) => {
      cmdQuery = e.target.value;
      cmdActiveIdx = 0;
      renderCmdResults(root);
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (cmdItems.length === 0) return;
        cmdActiveIdx = (cmdActiveIdx + 1) % cmdItems.length;
        updateActiveHighlight(root);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (cmdItems.length === 0) return;
        cmdActiveIdx = (cmdActiveIdx - 1 + cmdItems.length) % cmdItems.length;
        updateActiveHighlight(root);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        executeCmdItem(cmdActiveIdx);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeCmdPalette();
      }
    });

    setTimeout(() => input.focus(), 10);
  }

  function updateActiveHighlight(root) {
    const els = root.querySelectorAll('.cmd-item');
    els.forEach((el, i) => el.classList.toggle('active', i === cmdActiveIdx));
    const active = els[cmdActiveIdx];
    if (active) active.scrollIntoView({ block: 'nearest' });
  }

  function closeCmdPalette() {
    if (!cmdOpen) return;
    cmdOpen = false;
    const root = document.getElementById('cmdPaletteRoot');
    if (root) root.innerHTML = '';
    if (cmdPrevFocus && typeof cmdPrevFocus.focus === 'function') {
      try { cmdPrevFocus.focus(); } catch {}
    }
    cmdPrevFocus = null;
  }

  // Global keyboard shortcut (Ctrl/Cmd + K) & triggers
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (cmdOpen) closeCmdPalette();
      else openCmdPalette();
    } else if (e.key === 'Escape' && cmdOpen) {
      closeCmdPalette();
    }
  });

  function bindTriggers() {
    document.getElementById('sidebarCmdBtn')?.addEventListener('click', openCmdPalette);
    document.getElementById('mobileQuickFab')?.addEventListener('click', openCmdPalette);
  }

  // --------------------------------------------------------------------------
  // BOOT
  // --------------------------------------------------------------------------
  function initExtras() {
    bindTriggers();
    observeTodaySlot();
    if (timer) {
      if (timer.status === 'running' && getRemainingSec() <= 0) {
        completeTimer();
      } else {
        renderFocusPill();
        ensureTickLoop();
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initExtras);
  } else {
    initExtras();
  }

  window.LifeOS.focus = {
    start: startTimer,
    pauseToggle: togglePause,
    addFiveMinutes,
    stop: stopTimer,
    getSessions: readSessions,
  };
  window.LifeOS.commandPalette = {
    open: openCmdPalette,
    close: closeCmdPalette,
  };
})();
