/**
 * ============================================================================
 * 2027 Life OS — 64-Goal Mandala Chart (Harada Method 9x9)
 * - Desktop: Full 9x9 Bento grid (center theme, 8 pillars, 8 mirrored blocks)
 * - Mobile: Focus 3x3 overview with smooth zoom into each pillar + 9x9 pan toggle
 * - Goal / Pillar / Center Detail Drawer: edit, link Tasks/Habits, spawn new
 * - Automatic live progress rollup from linked Tasks, Habits, or manual target
 * ============================================================================
 */
(() => {
  'use strict';

  const { store, sync, ui, utils } = window.LifeOS;
  const { escapeHtml, safeColor, toDateStr, addDays, parseLocalDate, safeJsonArray } = utils;

  // Surrounding 8 slot indices (excluding center slot 4) mapped to pillarIndex / goalIndex 0..7
  const RING_SLOTS = [0, 1, 2, 3, 5, 6, 7, 8];

  const PILLAR_ICONS = {
    moon:       '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    activity:   '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
    salad:      '<path d="M7 21h10"/><path d="M12 21a9 9 0 0 0 9-9H3a9 9 0 0 0 9 9Z"/><path d="M11.38 12a2.4 2.4 0 0 1-.4-4.77 2.4 2.4 0 0 1 3.2-2.77 2.4 2.4 0 0 1 3.47-.63 2.4 2.4 0 0 1 3.37 3.37 2.4 2.4 0 0 1-1.1 3.7 2.51 2.51 0 0 1 .03 1.1"/>',
    target:     '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    sparkles:   '<path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/>',
    users:      '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    wallet:     '<path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/><path d="M18 12a2 2 0 0 0 0 4h4v-4Z"/>',
    smartphone: '<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>',
    compass:    '<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>',
    heart:      '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
    book:       '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>',
    flame:      '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  };

  const ICON_NAMES = Object.keys(PILLAR_ICONS);
  const PILLAR_COLORS = [
    '#7C8CF8', '#4ECDC4', '#7BC96F', '#F6AE5B',
    '#C38DF5', '#F48FB1', '#5AB9EA', '#94A3B8',
    '#6366F1', '#10B981', '#EF4444', '#F59E0B',
  ];

  // View state
  let mode = window.innerWidth >= 960 ? 'full' : 'focus'; // 'full' | 'focus'
  let zoomedPillar = null; // null (overview 3x3) or 0..7
  let activeDrawerCellId = null;
  let highlightedCellId = null;
  let highlightTimer = null;
  let isRollingUp = false;

  // --------------------------------------------------------------------------
  // HELPERS
  // --------------------------------------------------------------------------
  function safeBookCoverUrl(url) {
    if (window.LifeOS.media?.safeImageUrl) return window.LifeOS.media.safeImageUrl(url);
    const s = String(url || '').trim();
    return (/^https?:\/\//i.test(s) || /^data:image\/(jpeg|png|webp|gif);base64,/i.test(s)) ? s : '';
  }

  function bookShortInitials(title) {
    const parts = String(title || 'BK').trim().split(/\s+/).filter(Boolean);
    return parts.slice(0, 2).map((w) => w[0] || '').join('').toUpperCase() || 'BK';
  }

  function getLinkedBooks(cell) {
    if (!cell || cell.type === 'center') return [];
    if (window.LifeOS.books?.getBooksForMandalaCell) {
      return window.LifeOS.books.getBooksForMandalaCell(cell);
    }
    if (cell.type === 'pillar') {
      return store.getActive('Books').filter(
        (b) => b.pillarIndex !== '' && b.pillarIndex !== undefined && b.pillarIndex !== null && Number(b.pillarIndex) === Number(cell.pillarIndex)
      );
    }
    return [];
  }

  function getPillarBookBadgeStats(pillarIndex) {
    if (window.LifeOS.books?.getPillarBookStats) {
      return window.LifeOS.books.getPillarBookStats(pillarIndex);
    }
    const list = store.getActive('Books').filter(
      (b) => b.pillarIndex !== '' && b.pillarIndex !== undefined && b.pillarIndex !== null && Number(b.pillarIndex) === Number(pillarIndex)
    );
    return {
      total: list.length,
      finished: list.filter((b) => b.status === 'finished').length,
      reading: list.filter((b) => b.status === 'reading').length,
    };
  }

  function iconSvg(name, size = 16) {
    const inner = PILLAR_ICONS[name] || PILLAR_ICONS.target;
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
  }

  function getCell(cellId) {
    return window.LifeOS.getState().Mandala.find((c) => c.cellId === cellId) || null;
  }

  function getPillar(pIdx) {
    return window.LifeOS.getState().Mandala.find((c) => c.type === 'pillar' && Number(c.pillarIndex) === Number(pIdx)) || null;
  }

  function getGoal(pIdx, gIdx) {
    return window.LifeOS.getState().Mandala.find((c) => c.type === 'goal' && Number(c.pillarIndex) === Number(pIdx) && Number(c.goalIndex) === Number(gIdx)) || null;
  }

  function hexToRgba(hex, alpha) {
    const clean = safeColor(hex, '#6366F1').replace('#', '');
    const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
    const n = parseInt(full, 16);
    const r = (n >> 16) & 255;
    const g = (n >> 8) & 255;
    const b = n & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  // --------------------------------------------------------------------------
  // LIVE PROGRESS ROLLUP ENGINE (Tasks + Habits + Manual Targets)
  // --------------------------------------------------------------------------
  function computeHabitConsistencyRatio(habit, allLogs, todayStr) {
    const sched = store.getHabitScheduleDays(habit);
    const logs = allLogs.filter((l) => l.habitId === habit.id);
    if (logs.length === 0) return 0;

    // Earliest logged date bounds the window so brand-new habits don't look artificially low
    const earliest = logs.reduce((min, l) => (l.date && l.date < min ? l.date : min), todayStr);
    const thirtyAgo = addDays(todayStr, -29);
    const startStr = earliest > thirtyAgo ? earliest : thirtyAgo;

    const doneSet = new Set(logs.filter((l) => l.completed).map((l) => l.date));
    let scheduled = 0;
    let completed = 0;

    for (let cursor = startStr; cursor <= todayStr; cursor = addDays(cursor, 1)) {
      if (sched.includes(parseLocalDate(cursor).getDay())) {
        scheduled++;
        if (doneSet.has(cursor)) completed++;
      }
    }
    return scheduled > 0 ? completed / scheduled : 0;
  }

  function recalculateMandalaRollups(options = {}) {
    if (isRollingUp) return false;
    isRollingUp = true;

    let anyChanged = false;
    try {
      const state = window.LifeOS.getState();
      const tasks = store.getActive('Tasks');
      const habits = store.getActive('Habits');
      const logs = state.HabitLogs;
      const today = toDateStr();

      // Index linked tasks & habits by mandalaGoalId
      const tasksByGoal = new Map();
      tasks.forEach((t) => {
        if (!t.mandalaGoalId) return;
        if (!tasksByGoal.has(t.mandalaGoalId)) tasksByGoal.set(t.mandalaGoalId, []);
        tasksByGoal.get(t.mandalaGoalId).push(t);
      });

      const habitsByGoal = new Map();
      habits.forEach((h) => {
        if (!h.mandalaGoalId) return;
        if (!habitsByGoal.has(h.mandalaGoalId)) habitsByGoal.set(h.mandalaGoalId, []);
        habitsByGoal.get(h.mandalaGoalId).push(h);
      });

      const pendingUpdates = [];

      // 1. Sub-goals (64 cells)
      const goalPctByPillar = Array.from({ length: 8 }, () => []);
      for (let p = 0; p < 8; p++) {
        for (let g = 0; g < 8; g++) {
          const cell = getGoal(p, g);
          if (!cell) continue;
          const gTasks = tasksByGoal.get(cell.cellId) || [];
          const gHabits = habitsByGoal.get(cell.cellId) || [];
          let pct = 0;

          if (gTasks.length > 0 || gHabits.length > 0) {
            const parts = [];
            if (gTasks.length > 0) {
              const doneCount = gTasks.filter((t) => t.completed).length;
              parts.push((doneCount / gTasks.length) * 100);
            }
            if (gHabits.length > 0) {
              const avgHabit = gHabits.reduce((sum, h) => sum + computeHabitConsistencyRatio(h, logs, today), 0) / gHabits.length;
              parts.push(avgHabit * 100);
            }
            pct = Math.round(parts.reduce((a, b) => a + b, 0) / parts.length);
          } else if (cell.targetValue !== '' && Number(cell.targetValue) > 0) {
            const cur = Number(cell.currentValue) || 0;
            pct = Math.min(100, Math.max(0, Math.round((cur / Number(cell.targetValue)) * 100)));
          }

          const hasContent = Boolean((cell.title && cell.title.trim()) || gTasks.length || gHabits.length || (cell.targetValue !== '' && Number(cell.targetValue) > 0));
          if (hasContent) goalPctByPillar[p].push(pct);

          if (Number(cell.progressPct) !== pct) {
            pendingUpdates.push({ cellId: cell.cellId, progressPct: pct });
          }
        }
      }

      // 2. Pillars (8 cells) — combine active sub-goals plus directly linked tasks/habits
      const pillarPcts = [];
      for (let p = 0; p < 8; p++) {
        const pillar = getPillar(p);
        if (!pillar) continue;

        const samples = goalPctByPillar[p].slice();
        const directTasks = tasksByGoal.get(pillar.cellId) || [];
        const directHabits = habitsByGoal.get(pillar.cellId) || [];
        if (directTasks.length > 0) {
          samples.push((directTasks.filter((t) => t.completed).length / directTasks.length) * 100);
        }
        if (directHabits.length > 0) {
          const avg = directHabits.reduce((s, h) => s + computeHabitConsistencyRatio(h, logs, today), 0) / directHabits.length;
          samples.push(avg * 100);
        }

        const pPct = samples.length > 0
          ? Math.round(samples.reduce((a, b) => a + b, 0) / samples.length)
          : 0;
        pillarPcts.push(pPct);

        if (Number(pillar.progressPct) !== pPct) {
          pendingUpdates.push({ cellId: pillar.cellId, progressPct: pPct });
        }
      }

      // 3. Center cell (overall 2027 Mandala average across all 8 pillars)
      const center = getCell('center');
      if (center) {
        const cPct = pillarPcts.length > 0
          ? Math.round(pillarPcts.reduce((a, b) => a + b, 0) / pillarPcts.length)
          : 0;
        if (Number(center.progressPct) !== cPct) {
          pendingUpdates.push({ cellId: 'center', progressPct: cPct });
        }
      }

      if (pendingUpdates.length > 0) {
        anyChanged = true;
        pendingUpdates.forEach((upd) => {
          store.upsertRecord('Mandala', upd, { skipSync: true });
        });
        if (!options.silent) sync.scheduleBackgroundSync();
      }
    } finally {
      isRollingUp = false;
    }
    return anyChanged;
  }

  function getLinkedCounts(cellId) {
    const tasks = store.getActive('Tasks').filter((t) => t.mandalaGoalId === cellId);
    const habits = store.getActive('Habits').filter((h) => h.mandalaGoalId === cellId);
    return { tasks, habits };
  }

  // --------------------------------------------------------------------------
  // RENDER: MANDALA VIEW
  // --------------------------------------------------------------------------
  function renderMandalaView() {
    const container = document.getElementById('view-mandala');
    if (!container) return;

    recalculateMandalaRollups({ silent: true });

    const state = window.LifeOS.getState();
    const center = getCell('center') || { cellId: 'center', title: '2027: My Best Year Yet', color: '#6366F1', progressPct: 0 };
    const goalsDefined = state.Mandala.filter((c) => c.type === 'goal' && c.title && c.title.trim()).length;
    const totalLinked =
      store.getActive('Tasks').filter((t) => Boolean(t.mandalaGoalId)).length +
      store.getActive('Habits').filter((h) => Boolean(h.mandalaGoalId)).length;

    container.innerHTML = `
      <div class="view-header">
        <div>
          <h1>64-Goal Mandala Chart</h1>
          <p class="view-header-sub">
            <span class="tabular">${goalsDefined}/64</span> goals defined •
            <span class="tabular">${totalLinked}</span> linked tasks &amp; habits •
            <span class="tabular">${Number(center.progressPct) || 0}%</span> overall progress
          </p>
        </div>
        <div class="view-header-actions">
          <div class="segmented" role="tablist" aria-label="Mandala view mode">
            <button type="button" class="seg-btn${mode === 'focus' ? ' active' : ''}" data-mandala-mode="focus">3×3 Focus</button>
            <button type="button" class="seg-btn${mode === 'full' ? ' active' : ''}" data-mandala-mode="full">9×9 Board</button>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="mandalaEditCenterBtn">Edit Theme</button>
        </div>
      </div>

      ${mode === 'full' ? renderFullBoardHtml(center) : renderFocusBoardHtml(center)}
    `;

    bindMandalaEvents(container);
  }

  function renderFullBoardHtml(center) {
    let blocksHtml = '';
    for (let slot = 0; slot < 9; slot++) {
      if (slot === 4) {
        blocksHtml += renderCenterMacroBlockHtml(center);
      } else {
        const pIdx = RING_SLOTS.indexOf(slot);
        blocksHtml += renderPillarMacroBlockHtml(pIdx);
      }
    }

    return `
      <div class="mandala-board-scroll" role="region" aria-label="Scrollable 9 by 9 Mandala board">
        <div class="mandala-9x9 mandala-cluster-board">${blocksHtml}</div>
      </div>
      <p class="mandala-legend-note">
        Click any cell to open the slide-over inspector — edit goals, set targets, or link / spawn Tasks &amp; Habits. Progress rolls up automatically to your 2027 center anchor.
      </p>
    `;
  }

  function renderCenterMacroBlockHtml(center) {
    let cells = '';
    for (let s = 0; s < 9; s++) {
      if (s === 4) {
        const cColor = safeColor(center.color, '#0f766e');
        cells += `
          <button type="button" class="m-cell m-center" data-open-cell="center" style="--m-color:${escapeHtml(cColor)}">
            <span class="m-center-icon">${iconSvg(center.icon || 'compass', 16)}</span>
            <span class="m-cell-title rtl-safe bidi-auto" dir="auto">${escapeHtml(center.title || '2027: My Best Year Yet')}</span>
            <span class="m-cell-pct tabular">${Number(center.progressPct) || 0}%</span>
          </button>
        `;
      } else {
        const pIdx = RING_SLOTS.indexOf(s);
        const p = getPillar(pIdx);
        if (!p) continue;
        const color = safeColor(p.color, '#0f766e');
        cells += `
          <button type="button" class="m-cell m-pillar" data-open-cell="${escapeHtml(p.cellId)}" style="--m-color:${escapeHtml(color)};--m-tint:${hexToRgba(color, 0.14)}">
            <span class="m-pillar-icon">${iconSvg(p.icon, 14)}</span>
            <span class="m-cell-title rtl-safe bidi-auto" dir="auto">${escapeHtml(p.title)}</span>
            <span class="m-cell-pct tabular">${Number(p.progressPct) || 0}%</span>
            <span class="m-bar"><span style="width:${Number(p.progressPct) || 0}%"></span></span>
          </button>
        `;
      }
    }
    return `
      <div class="m-block m-block-center m-cluster-anchor">
        <div class="m-cluster-head m-cluster-head-center">
          <span>2027 Core Anchor</span>
          <span class="tabular">${Number(center.progressPct) || 0}%</span>
        </div>
        <div class="m-cluster-grid">${cells}</div>
      </div>
    `;
  }

  function renderPillarMacroBlockHtml(pIdx) {
    const p = getPillar(pIdx);
    const pColor = safeColor(p && p.color, '#0f766e');
    let cells = '';
    for (let s = 0; s < 9; s++) {
      if (s === 4) {
        cells += `
          <button type="button" class="m-cell m-pillar-mirror" data-open-cell="${escapeHtml(p.cellId)}" style="--m-color:${escapeHtml(pColor)};--m-tint:${hexToRgba(pColor, 0.18)}">
            <span class="m-pillar-icon">${iconSvg(p.icon, 13)}</span>
            <span class="m-cell-title rtl-safe bidi-auto" dir="auto">${escapeHtml(p.title)}</span>
            <span class="m-cell-pct tabular">${Number(p.progressPct) || 0}%</span>
          </button>
        `;
      } else {
        const gIdx = RING_SLOTS.indexOf(s);
        const g = getGoal(pIdx, gIdx);
        if (!g) continue;
        const linked = getLinkedCounts(g.cellId);
        const linkTotal = linked.tasks.length + linked.habits.length;
        const pct = Number(g.progressPct) || 0;
        const hasTitle = Boolean(g.title && g.title.trim());

        cells += `
          <button type="button" class="m-cell m-goal${hasTitle ? ' filled' : ''}${pct >= 100 ? ' done' : ''}${highlightedCellId === g.cellId ? ' m-cell-highlighted' : ''}" data-open-cell="${escapeHtml(g.cellId)}" style="--m-color:${escapeHtml(pColor)};--m-tint:${hexToRgba(pColor, 0.08)}">
            <span class="m-cell-title rtl-safe bidi-auto" dir="auto">${hasTitle ? escapeHtml(g.title) : `<span class="m-empty-plus">+</span>`}</span>
            ${(hasTitle || linkTotal > 0 || pct > 0) ? `
              <span class="m-goal-foot">
                ${linkTotal > 0 ? `<span class="m-link-dot tabular">${linkTotal}</span>` : '<span></span>'}
                <span class="m-cell-pct tabular">${pct}%</span>
              </span>
              <span class="m-bar"><span style="width:${pct}%"></span></span>
            ` : ''}
          </button>
        `;
      }
    }
    const bStats = getPillarBookBadgeStats(p.pillarIndex);
    const bookBadgeHtml = bStats.total > 0
      ? `<span class="m-pillar-book-badge tabular" title="${bStats.total} linked book${bStats.total === 1 ? '' : 's'} · ${bStats.finished} finished">${bStats.total}b${bStats.finished > 0 ? ` · ${bStats.finished}✓` : ''}</span>`
      : '';
    return `
      <div class="m-block m-cluster" style="--m-color:${escapeHtml(pColor)};--m-tint:${hexToRgba(pColor, 0.09)}">
        <button type="button" class="m-cluster-head${highlightedCellId === p.cellId ? ' m-cell-highlighted' : ''}" data-open-cell="${escapeHtml(p.cellId)}" style="--m-color:${escapeHtml(pColor)};--m-tint:${hexToRgba(pColor, 0.14)}">
          <span class="m-cluster-head-title rtl-safe bidi-auto" dir="auto"><span class="chip-dot" style="background:${escapeHtml(pColor)}"></span>${escapeHtml(p.title)}</span>
          <span class="m-cluster-head-meta">${bookBadgeHtml}<span class="tabular">${Number(p.progressPct) || 0}%</span></span>
        </button>
        <div class="m-cluster-grid">${cells}</div>
      </div>
    `;
  }

  function renderFocusBoardHtml(center) {
    // Overview 3x3: Center theme + 8 pillars
    if (zoomedPillar === null) {
      let cells = '';
      for (let s = 0; s < 9; s++) {
        if (s === 4) {
          const cColor = safeColor(center.color, '#0f766e');
          cells += `
            <button type="button" class="m-focus-cell m-focus-center" data-open-cell="center" style="--m-color:${escapeHtml(cColor)}">
              <span class="m-center-icon">${iconSvg(center.icon || 'compass', 22)}</span>
              <span class="m-focus-title rtl-safe" dir="auto">${escapeHtml(center.title || '2027: My Best Year Yet')}</span>
              <span class="m-focus-meta tabular">${Number(center.progressPct) || 0}% overall</span>
            </button>
          `;
        } else {
          const pIdx = RING_SLOTS.indexOf(s);
          const p = getPillar(pIdx);
          if (!p) continue;
          const color = safeColor(p.color, '#0f766e');
          const definedCount = window.LifeOS.getState().Mandala.filter((c) => c.type === 'goal' && Number(c.pillarIndex) === pIdx && c.title && c.title.trim()).length;
          const pBooks = getPillarBookBadgeStats(pIdx);
          cells += `
            <button type="button" class="m-focus-cell m-focus-pillar${highlightedCellId === p.cellId ? ' m-cell-highlighted' : ''}" data-zoom-pillar="${pIdx}" style="--m-color:${escapeHtml(color)};--m-tint:${hexToRgba(color, 0.14)}">
              <span class="m-focus-icon-badge" style="background:${hexToRgba(color, 0.2)};color:${escapeHtml(color)}">${iconSvg(p.icon, 20)}</span>
              <span class="m-focus-title rtl-safe" dir="auto">${escapeHtml(p.title)}</span>
              <span class="m-focus-meta tabular">${definedCount}/8 goals • ${Number(p.progressPct) || 0}%</span>
              ${pBooks.total > 0 ? `<span class="m-pillar-book-badge m-focus-book-badge tabular">${pBooks.total} book${pBooks.total === 1 ? '' : 's'} · ${pBooks.finished} finished</span>` : ''}
              <span class="m-bar"><span style="width:${Number(p.progressPct) || 0}%"></span></span>
            </button>
          `;
        }
      }
      return `
        <div class="card mandala-focus-card">
          <div class="mandala-focus-grid">${cells}</div>
          <p class="mandala-legend-note" style="margin-top:14px;">Tap any pillar to zoom into its 8 actionable goals. Switch to <strong>9×9 Board</strong> to view all 81 cells at once.</p>
        </div>
      `;
    }

    // Zoomed Pillar 3x3: mirrored pillar center + 8 goals
    const p = getPillar(zoomedPillar);
    const pColor = safeColor(p && p.color, '#0f766e');
    const pBooks = getPillarBookBadgeStats(zoomedPillar);
    let cells = '';
    for (let s = 0; s < 9; s++) {
      if (s === 4) {
        cells += `
          <button type="button" class="m-focus-cell m-focus-center${highlightedCellId === p.cellId ? ' m-cell-highlighted' : ''}" data-open-cell="${escapeHtml(p.cellId)}" style="--m-color:${escapeHtml(pColor)};background:${hexToRgba(pColor, 0.16)};border-color:${hexToRgba(pColor, 0.45)}">
            <span class="m-focus-icon-badge" style="background:${escapeHtml(pColor)};color:var(--on-danger)">${iconSvg(p.icon, 20)}</span>
            <span class="m-focus-title rtl-safe" dir="auto" style="color:var(--text-primary)">${escapeHtml(p.title)}</span>
            <span class="m-focus-meta tabular" style="color:var(--text-secondary)">${Number(p.progressPct) || 0}% • Edit pillar</span>
            ${pBooks.total > 0 ? `<span class="m-pillar-book-badge m-focus-book-badge tabular">${pBooks.total} book${pBooks.total === 1 ? '' : 's'} · ${pBooks.finished} finished</span>` : ''}
          </button>
        `;
      } else {
        const gIdx = RING_SLOTS.indexOf(s);
        const g = getGoal(zoomedPillar, gIdx);
        const linked = getLinkedCounts(g.cellId);
        const linkTotal = linked.tasks.length + linked.habits.length;
        const pct = Number(g.progressPct) || 0;
        const hasTitle = Boolean(g.title && g.title.trim());

        cells += `
          <button type="button" class="m-focus-cell m-focus-goal${hasTitle ? ' filled' : ''}${highlightedCellId === g.cellId ? ' m-cell-highlighted' : ''}" data-open-cell="${escapeHtml(g.cellId)}" style="--m-color:${escapeHtml(pColor)};--m-tint:${hexToRgba(pColor, 0.08)}">
            <span class="m-focus-goal-num tabular">Goal ${gIdx + 1}</span>
            <span class="m-focus-title rtl-safe" dir="auto">${hasTitle ? escapeHtml(g.title) : '<span style="color:var(--text-subtle);font-weight:500;">+ Add goal</span>'}</span>
            <span class="m-focus-meta tabular">${linkTotal > 0 ? `${linkTotal} linked • ` : ''}${pct}%</span>
            <span class="m-bar"><span style="width:${pct}%"></span></span>
          </button>
        `;
      }
    }

    return `
      <div class="card mandala-focus-card">
        <div class="mandala-zoom-bar">
          <button type="button" class="btn btn-secondary btn-sm" id="mandalaBackBtn">← All 8 Pillars</button>
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="chip" style="background:${hexToRgba(pColor, 0.16)};color:${escapeHtml(pColor)};border:none;">${escapeHtml(p.title)}</span>
            <button type="button" class="btn btn-ghost btn-sm" data-open-cell="${escapeHtml(p.cellId)}">Edit Pillar</button>
          </div>
        </div>
        <div class="mandala-focus-grid">${cells}</div>
      </div>
    `;
  }

  function bindMandalaEvents(container) {
    container.querySelectorAll('[data-mandala-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        mode = btn.dataset.mandalaMode;
        renderMandalaView();
      });
    });

    container.querySelector('#mandalaEditCenterBtn')?.addEventListener('click', () => openMandalaDrawer('center'));
    container.querySelector('#mandalaBackBtn')?.addEventListener('click', () => {
      zoomedPillar = null;
      renderMandalaView();
    });

    container.querySelectorAll('[data-zoom-pillar]').forEach((btn) => {
      btn.addEventListener('click', () => {
        zoomedPillar = Number(btn.dataset.zoomPillar);
        renderMandalaView();
      });
    });

    container.querySelectorAll('[data-open-cell]').forEach((btn) => {
      btn.addEventListener('click', () => openMandalaDrawer(btn.dataset.openCell));
    });
  }

  // --------------------------------------------------------------------------
  // DETAIL DRAWER (Edit Cell, Link/Unlink Tasks & Habits, Spawn New)
  // --------------------------------------------------------------------------
  function ensureDrawerElement() {
    let backdrop = document.getElementById('mandalaDrawerBackdrop');
    if (backdrop) return backdrop;

    backdrop = document.createElement('div');
    backdrop.id = 'mandalaDrawerBackdrop';
    backdrop.className = 'drawer-backdrop hidden';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.innerHTML = `<aside class="drawer m-inspector" id="mandalaDrawerPanel" role="dialog" aria-modal="true" aria-label="Goal Inspector"></aside>`;
    document.body.appendChild(backdrop);

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeMandalaDrawer();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !backdrop.classList.contains('hidden')) {
        closeMandalaDrawer();
      }
    });
    return backdrop;
  }

  function openMandalaDrawer(cellId) {
    activeDrawerCellId = cellId;
    const backdrop = ensureDrawerElement();
    renderMandalaDrawer();
    backdrop.classList.remove('hidden');
  }

  function closeMandalaDrawer() {
    activeDrawerCellId = null;
    document.getElementById('mandalaDrawerBackdrop')?.classList.add('hidden');
  }

  function renderMandalaDrawer() {
    const panel = document.getElementById('mandalaDrawerPanel');
    if (!panel || !activeDrawerCellId) return;

    recalculateMandalaRollups({ silent: true });
    const cell = getCell(activeDrawerCellId);
    if (!cell) return;

    const isCenter = cell.type === 'center';
    const isPillar = cell.type === 'pillar';
    const isGoal = cell.type === 'goal';
    const parentPillar = isGoal ? getPillar(cell.pillarIndex) : null;
    const color = safeColor(cell.color || (parentPillar && parentPillar.color), '#6366F1');

    const linked = getLinkedCounts(cell.cellId);
    const linkedBooks = getLinkedBooks(cell);
    const hasAutoLinks = linked.tasks.length > 0 || linked.habits.length > 0;
    const allUnlinkedTasks = store.getActive('Tasks').filter((t) => t.mandalaGoalId !== cell.cellId && !t.completed);
    const allUnlinkedHabits = store.getActive('Habits').filter((h) => h.mandalaGoalId !== cell.cellId);

    const headingLabel = isCenter
      ? '2027 Center Theme'
      : isPillar
        ? `Life Pillar #${Number(cell.pillarIndex) + 1}`
        : `${parentPillar ? parentPillar.title : 'Pillar'} • Goal ${Number(cell.goalIndex) + 1}`;

    panel.innerHTML = `
      <div class="drawer-header" style="border-top:4px solid ${escapeHtml(color)};">
        <div>
          <span class="chip" style="background:${hexToRgba(color, 0.16)};color:${escapeHtml(color)};border:none;margin-bottom:6px;">${escapeHtml(headingLabel)}</span>
          <h2 style="font-size:18px;font-weight:800;">${escapeHtml(cell.title || 'Untitled Goal')}</h2>
        </div>
        <button type="button" class="icon-btn sm" id="closeMandalaDrawerBtn" aria-label="Close drawer">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </div>

      <div class="drawer-body">
        <!-- Progress Banner -->
        <div class="drawer-progress-box">
          <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px;">
            <span style="font-size:12px;font-weight:600;color:var(--text-muted);">
              ${hasAutoLinks ? 'Live Rollup Progress' : (isGoal ? 'Goal Progress' : 'Average Progress')}
            </span>
            <span class="tabular" style="font-family:var(--font-display);font-weight:800;font-size:18px;color:${escapeHtml(color)};">${Number(cell.progressPct) || 0}%</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${Number(cell.progressPct) || 0}%;background:${escapeHtml(color)};"></div>
          </div>
        </div>

        <!-- Edit Form -->
        <form id="mandalaCellForm" style="display:flex;flex-direction:column;gap:14px;">
          <div class="field">
            <label for="mCellTitle">${isCenter ? 'Central 2027 Theme' : (isPillar ? 'Pillar Name' : 'Actionable Goal')}</label>
            <input id="mCellTitle" type="text" class="input" value="${escapeHtml(cell.title || '')}" placeholder="${isGoal ? 'e.g. Run a half-marathon by October' : ''}" maxlength="120" />
          </div>

          ${(isPillar || isCenter) ? `
            <div class="field">
              <label>Icon</label>
              <div class="icon-picker-grid">
                ${ICON_NAMES.map((ic) => `
                  <button type="button" class="icon-pick-btn${cell.icon === ic ? ' selected' : ''}" data-pick-icon="${ic}" title="${ic}">
                    ${iconSvg(ic, 18)}
                  </button>
                `).join('')}
              </div>
            </div>
            <div class="field">
              <label>Accent Color</label>
              <div class="swatch-row">
                ${PILLAR_COLORS.map((hex) => `
                  <button type="button" class="swatch-btn${color.toLowerCase() === hex.toLowerCase() ? ' selected' : ''}" data-pick-color="${hex}" style="background:${hex}"></button>
                `).join('')}
              </div>
            </div>
          ` : ''}

          ${isGoal ? `
            <div class="field-row">
              <div class="field">
                <label for="mCellCurrent">Current Value</label>
                <input id="mCellCurrent" type="number" step="any" class="input" value="${escapeHtml(cell.currentValue !== '' ? cell.currentValue : '')}" placeholder="e.g. 4" />
              </div>
              <div class="field">
                <label for="mCellTarget">Target Value</label>
                <input id="mCellTarget" type="number" step="any" class="input" value="${escapeHtml(cell.targetValue !== '' ? cell.targetValue : '')}" placeholder="e.g. 12" />
              </div>
            </div>
            ${hasAutoLinks ? '<p class="field-hint">Linked Tasks/Habits automatically drive this goal\'s progress %. Manual target acts as fallback when nothing is linked.</p>' : ''}
          ` : ''}

          <button type="submit" class="btn btn-primary">Save Changes</button>
        </form>

        ${!isCenter ? `
          <div class="sidebar-divider"></div>

          <!-- Spawn Actions -->
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" id="spawnTaskFromGoalBtn" style="flex:1;">+ Spawn Task</button>
            <button type="button" class="btn btn-secondary btn-sm" id="spawnHabitFromGoalBtn" style="flex:1;">+ Spawn Habit</button>
          </div>

          <!-- Linked Tasks -->
          <div class="drawer-section">
            <div class="drawer-section-head">
              <h3>Linked Tasks (${linked.tasks.length})</h3>
            </div>
            ${linked.tasks.length > 0
              ? linked.tasks.map((t) => `
                <div class="linked-item">
                  <button type="button" class="check-btn${t.completed ? ' checked' : ''}" style="margin:0;width:22px;height:22px;" data-m-toggle-task="${escapeHtml(t.id)}">
                    ${t.completed ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M20 6 9 17l-5-5"/></svg>' : ''}
                  </button>
                  <span style="flex:1;font-size:13px;${t.completed ? 'text-decoration:line-through;opacity:0.6;' : ''}">${escapeHtml(t.title)}</span>
                  <button type="button" class="icon-btn sm" data-m-unlink-task="${escapeHtml(t.id)}" title="Unlink">×</button>
                </div>
              `).join('')
              : '<p class="field-hint">No tasks linked yet.</p>'}
            ${allUnlinkedTasks.length > 0 ? `
              <div style="display:flex;gap:6px;margin-top:8px;">
                <select id="linkExistingTaskSelect" class="select" style="min-height:36px;font-size:12.5px;">
                  <option value="">Link an existing task…</option>
                  ${allUnlinkedTasks.map((t) => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.title)}</option>`).join('')}
                </select>
                <button type="button" id="linkExistingTaskBtn" class="btn btn-secondary btn-sm">Link</button>
              </div>
            ` : ''}
          </div>

          <!-- Linked Habits -->
          <div class="drawer-section">
            <div class="drawer-section-head">
              <h3>Linked Habits (${linked.habits.length})</h3>
            </div>
            ${linked.habits.length > 0
              ? linked.habits.map((h) => {
                const ratio = Math.round(computeHabitConsistencyRatio(h, window.LifeOS.getState().HabitLogs, toDateStr()) * 100);
                return `
                  <div class="linked-item">
                    <span class="chip-dot" style="background:${escapeHtml(safeColor(h.color, color))};width:10px;height:10px;"></span>
                    <span style="flex:1;font-size:13px;">${escapeHtml(h.title)}</span>
                    <span class="chip tabular">${ratio}%</span>
                    <button type="button" class="icon-btn sm" data-m-unlink-habit="${escapeHtml(h.id)}" title="Unlink">×</button>
                  </div>
                `;
              }).join('')
              : '<p class="field-hint">No habits linked yet.</p>'}
            ${allUnlinkedHabits.length > 0 ? `
              <div style="display:flex;gap:6px;margin-top:8px;">
                <select id="linkExistingHabitSelect" class="select" style="min-height:36px;font-size:12.5px;">
                  <option value="">Link an existing habit…</option>
                  ${allUnlinkedHabits.map((h) => `<option value="${escapeHtml(h.id)}">${escapeHtml(h.title)}</option>`).join('')}
                </select>
                <button type="button" id="linkExistingHabitBtn" class="btn btn-secondary btn-sm">Link</button>
              </div>
            ` : ''}
          </div>
          <!-- Linked Books -->
          <div class="drawer-section">
            <div class="drawer-section-head">
              <h3>Linked Books (${linkedBooks.length})</h3>
              <div class="m-drawer-book-actions">
                <button type="button" class="btn btn-ghost btn-sm" id="mFilterBooksBtn">In Books →</button>
                <button type="button" class="btn btn-secondary btn-sm" id="mAddBookBtn">+ Book</button>
              </div>
            </div>
            ${linkedBooks.length > 0
              ? `<div class="m-linked-books-list">
                  ${linkedBooks.map((b) => {
                    const cover = safeBookCoverUrl(b.coverUrl);
                    const wk = Number(b.weekNum) >= 1 && Number(b.weekNum) <= 52 ? `W${String(Number(b.weekNum)).padStart(2, '0')}` : '—';
                    const cur = Math.max(0, Number(b.currentPage) || 0);
                    const tot = Math.max(0, Number(b.totalPages) || 0);
                    const stCls = b.status === 'finished' ? 'finished' : (b.status === 'reading' ? 'reading' : 'to-read');
                    const stLbl = b.status === 'finished' ? 'Finished' : (b.status === 'reading' ? 'Reading' : 'To Read');
                    const pagesTxt = tot > 0 ? `${cur}/${tot}p` : (cur > 0 ? `${cur}p` : stLbl);
                    const pVarIdx = Number(b.pillarIndex);
                    const coverStyle = !Number.isNaN(pVarIdx) && pVarIdx >= 0 && pVarIdx <= 7
                      ? `--bk-color:var(--pillar-${pVarIdx});`
                      : `--bk-color:${escapeHtml(color)};`;
                    return `
                      <button type="button" class="m-linked-book-row" data-m-open-book="${escapeHtml(b.id)}">
                        <span class="m-linked-book-cover" style="${coverStyle}">
                          ${cover
                            ? `<img src="${escapeHtml(cover)}" alt="" loading="lazy" />`
                            : `<span class="tabular" dir="auto">${escapeHtml(bookShortInitials(b.title))}</span>`}
                        </span>
                        <span class="m-linked-book-main">
                          <span class="m-linked-book-title rtl-safe bidi-auto" dir="auto">${escapeHtml(b.title || 'Untitled Book')}</span>
                          <span class="m-linked-book-meta tabular">
                            <span class="m-linked-book-wk">${wk}</span>
                            <span aria-hidden="true">·</span>
                            <span>${escapeHtml(pagesTxt)}</span>
                          </span>
                        </span>
                        <span class="m-linked-book-dot ${stCls}" title="${escapeHtml(stLbl)}" aria-label="${escapeHtml(stLbl)}"></span>
                      </button>
                    `;
                  }).join('')}
                </div>`
              : `<p class="field-hint">${isGoal ? 'No books linked to this sub-goal yet.' : 'No books linked to this pillar yet.'}</p>`}
          </div>
        ` : ''}

        ${isPillar ? `
          <div class="sidebar-divider"></div>
          <button type="button" class="btn btn-secondary" id="drawerZoomPillarBtn">View All 8 Goals for ${escapeHtml(cell.title)}</button>
        ` : ''}
      </div>
    `;

    let draftIcon = cell.icon || 'compass';
    let draftColor = color;

    panel.querySelector('#closeMandalaDrawerBtn')?.addEventListener('click', closeMandalaDrawer);

    panel.querySelectorAll('[data-pick-icon]').forEach((btn) => {
      btn.addEventListener('click', () => {
        draftIcon = btn.dataset.pickIcon;
        panel.querySelectorAll('[data-pick-icon]').forEach((b) => b.classList.toggle('selected', b === btn));
      });
    });

    panel.querySelectorAll('[data-pick-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        draftColor = btn.dataset.pickColor;
        panel.querySelectorAll('[data-pick-color]').forEach((b) => b.classList.toggle('selected', b === btn));
      });
    });

    panel.querySelector('#mandalaCellForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = panel.querySelector('#mCellTitle').value.trim();
      const patch = { cellId: cell.cellId, title };
      if (isPillar || isCenter) {
        patch.icon = draftIcon;
        patch.color = draftColor;
      }
      if (isGoal) {
        const curEl = panel.querySelector('#mCellCurrent');
        const tgtEl = panel.querySelector('#mCellTarget');
        patch.currentValue = curEl.value === '' ? '' : Number(curEl.value);
        patch.targetValue = tgtEl.value === '' ? '' : Number(tgtEl.value);
      }
      store.upsertRecord('Mandala', patch);

      // Propagate pillar accent color down to its 8 sub-goals so the 9x9 board stays cohesive
      if (isPillar && draftColor !== color) {
        for (let g = 0; g < 8; g++) {
          const gc = getGoal(cell.pillarIndex, g);
          if (gc) store.upsertRecord('Mandala', { cellId: gc.cellId, color: draftColor });
        }
      }

      recalculateMandalaRollups();
      ui.toast('Mandala cell saved', 'success');
      renderMandalaDrawer();
    });

    panel.querySelector('#spawnTaskFromGoalBtn')?.addEventListener('click', () => {
      ui.openTaskModal(null, {
        title: cell.title ? '' : '',
        mandalaGoalId: cell.cellId,
        dueDate: toDateStr(),
      });
    });

    panel.querySelector('#spawnHabitFromGoalBtn')?.addEventListener('click', () => {
      ui.openHabitModal(null, {
        mandalaGoalId: cell.cellId,
        color,
      });
    });

    panel.querySelector('#linkExistingTaskBtn')?.addEventListener('click', () => {
      const id = panel.querySelector('#linkExistingTaskSelect').value;
      if (!id) return;
      store.upsertRecord('Tasks', { id, mandalaGoalId: cell.cellId });
      recalculateMandalaRollups();
      renderMandalaDrawer();
      ui.toast('Task linked to goal', 'success');
    });

    panel.querySelector('#linkExistingHabitBtn')?.addEventListener('click', () => {
      const id = panel.querySelector('#linkExistingHabitSelect').value;
      if (!id) return;
      store.upsertRecord('Habits', { id, mandalaGoalId: cell.cellId });
      recalculateMandalaRollups();
      renderMandalaDrawer();
      ui.toast('Habit linked to goal', 'success');
    });

    panel.querySelectorAll('[data-m-unlink-task]').forEach((btn) => {
      btn.addEventListener('click', () => {
        store.upsertRecord('Tasks', { id: btn.dataset.mUnlinkTask, mandalaGoalId: '' });
        recalculateMandalaRollups();
        renderMandalaDrawer();
      });
    });

    panel.querySelectorAll('[data-m-unlink-habit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        store.upsertRecord('Habits', { id: btn.dataset.mUnlinkHabit, mandalaGoalId: '' });
        recalculateMandalaRollups();
        renderMandalaDrawer();
      });
    });

    panel.querySelectorAll('[data-m-toggle-task]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const taskId = btn.dataset.mToggleTask;
        const prev = (window.LifeOS.getState().Tasks || []).find((t) => t.id === taskId);
        const wasDone = Boolean(prev && prev.completed);
        store.toggleTaskComplete(taskId);
        recalculateMandalaRollups();
        renderMandalaDrawer();
        if (!wasDone) {
          const fresh = Array.from(panel.querySelectorAll('[data-m-toggle-task]'))
            .find((el) => el.dataset.mToggleTask === taskId);
          if (fresh) window.LifeOSCompletionFX?.trigger(fresh, 'task');
          else window.LifeOSCompletionFX?.play('task');
        }
      });
    });

    panel.querySelector('#drawerZoomPillarBtn')?.addEventListener('click', () => {
      zoomedPillar = Number(cell.pillarIndex);
      mode = 'focus';
      closeMandalaDrawer();
      renderMandalaView();
    });

    panel.querySelector('#mAddBookBtn')?.addEventListener('click', () => {
      if (window.LifeOS.books?.openBookModal) {
        window.LifeOS.books.openBookModal(null, {
          pillarIndex: Number(cell.pillarIndex),
          subGoalCellId: isGoal ? cell.cellId : '',
        });
      }
    });

    panel.querySelector('#mFilterBooksBtn')?.addEventListener('click', () => {
      closeMandalaDrawer();
      if (window.LifeOS.books?.setPillarFilter) {
        window.LifeOS.books.setPillarFilter(Number(cell.pillarIndex));
      }
      ui.navigateTo('books');
    });

    panel.querySelectorAll('[data-m-open-book]').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.LifeOS.books?.openBookModal?.(btn.dataset.mOpenBook);
      });
    });
  }

  const READING_GOAL_RE = /52\s*books?|\bbooks?\b|\bread(?:ing)?\b|كتاب|كتب|قراءة/i;

  function findMindsetPillar() {
    const pillars = window.LifeOS.getState().Mandala
      .filter((c) => c.type === 'pillar')
      .sort((a, b) => Number(a.pillarIndex) - Number(b.pillarIndex));
    return pillars.find((p) => /mindset/i.test(String(p.title || ''))) || null;
  }

  function resolveReadingGoalForBook(book = {}, subGoalCellId = '') {
    const state = window.LifeOS.getState();
    const mandala = state.Mandala || [];

    // 1. Explicit sub-goal link (from parameter or optional legacy/in-memory fields)
    const explicitId = subGoalCellId
      || book.linkedGoalId
      || book.mandalaGoalId
      || (window.LifeOS.books?.getBookSubGoal ? window.LifeOS.books.getBookSubGoal(book.id) : '');
    if (explicitId) {
      const explicitCell = mandala.find((c) => c.cellId === explicitId && c.type === 'goal');
      if (explicitCell) return explicitCell;
    }

    const searchInPillar = (pillar) => {
      if (!pillar) return null;
      const goals = mandala
        .filter((c) => c.type === 'goal' && Number(c.pillarIndex) === Number(pillar.pillarIndex))
        .sort((a, b) => Number(a.goalIndex) - Number(b.goalIndex));
      return goals.find((g) => READING_GOAL_RE.test(String(g.title || ''))) || null;
    };

    // 2. Reading/book sub-goal inside the Mindset pillar
    const mindsetPillar = findMindsetPillar();
    const mindsetGoal = searchInPillar(mindsetPillar);
    if (mindsetGoal) return mindsetGoal;

    // 3. Fallback: reading/book sub-goal inside the book's own linked pillar
    if (book && book.pillarIndex !== '' && book.pillarIndex !== undefined && book.pillarIndex !== null) {
      const linkedPillar = getPillar(book.pillarIndex);
      const linkedGoal = searchInPillar(linkedPillar);
      if (linkedGoal) return linkedGoal;
    }

    return null;
  }

  function focusAndOpenCell(cellId) {
    const cell = getCell(cellId);
    if (!cell) return;
    highlightedCellId = cellId;
    if (highlightTimer) clearTimeout(highlightTimer);
    if (mode === 'focus' && cell.type !== 'center') {
      zoomedPillar = Number(cell.pillarIndex);
    }
    renderMandalaView();
    openMandalaDrawer(cellId);
    requestAnimationFrame(() => {
      const targetEl = document.querySelector(`#view-mandala [data-open-cell="${CSS.escape(cellId)}"]`);
      targetEl?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
    });
    highlightTimer = setTimeout(() => {
      highlightedCellId = null;
      document.querySelectorAll('#view-mandala .m-cell-highlighted').forEach((el) => el.classList.remove('m-cell-highlighted'));
    }, 2400);
  }

  // Keep drawer & rollups synchronized whenever Tasks/Habits/HabitLogs/Books change
  store.subscribe(() => {
    recalculateMandalaRollups();
    const backdrop = document.getElementById('mandalaDrawerBackdrop');
    const panel = document.getElementById('mandalaDrawerPanel');
    const isEditingInsideDrawer = panel && panel.contains(document.activeElement)
      && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (activeDrawerCellId && backdrop && !backdrop.classList.contains('hidden') && !isEditingInsideDrawer) {
      renderMandalaDrawer();
    }
    const viewMandala = document.getElementById('view-mandala');
    if (viewMandala && viewMandala.classList.contains('active') && !isEditingInsideDrawer) {
      renderMandalaView();
    }
  });

  // Register view renderer
  ui.registerViewRenderer('mandala', renderMandalaView);

  // Expose helper for Vision Board / Journal / Calendar / Books
  window.LifeOS.mandala = {
    recalculateMandalaRollups,
    renderMandalaView,
    openMandalaDrawer,
    focusAndOpenCell,
    findMindsetPillar,
    resolveReadingGoalForBook,
    getPillar,
    iconSvg,
    hexToRgba,
  };
})();
