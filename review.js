/**
 * ============================================================================
 * 2027 Life OS v2.0 — Weekly & Monthly Review View (Phase B)
 * - Last 7 Days / Last 30 Days segmented toggle
 * - Monospace KPI strip: Tasks Completed, Habit Consistency %, Focus Time,
 *   Average Mood & Energy
 * - Ranked 8-pillar Mandala momentum bars (click to inspect in drawer)
 * - Lightweight inline SVG Mood & Energy trend chart (zero external deps)
 * - One-click "Save Review to Journal & Doc" appending a tagged summary
 *   to today's JournalMeta entry (synced to monthly Google Doc via Code.gs)
 * ============================================================================
 */
(() => {
  'use strict';

  const { store, ui, utils } = window.LifeOS;
  const { escapeHtml, safeColor, toDateStr, addDays, parseLocalDate, safeJsonArray } = utils;

  const FOCUS_STORAGE_KEY = 'lifeos_2027_focus_sessions';
  let rangeDays = 7; // 7 | 30

  // --------------------------------------------------------------------------
  // DATA HELPERS
  // --------------------------------------------------------------------------
  function readFocusSessions() {
    try {
      const raw = localStorage.getItem(FOCUS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function formatDuration(totalMinutes) {
    const mins = Math.max(0, Math.round(Number(totalMinutes) || 0));
    if (mins < 60) return `${mins}m`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m === 0 ? `${h}h` : `${h}h ${m}m`;
  }

  function getDateWindow(days, todayStr) {
    const dates = [];
    for (let i = days - 1; i >= 0; i--) {
      dates.push(addDays(todayStr, -i));
    }
    return {
      startDate: dates[0],
      endDate: dates[dates.length - 1],
      dates,
      dateSet: new Set(dates),
    };
  }

  function computeMetrics(days) {
    // Keep Mandala rollup progress fresh before computing pillar momentum
    if (window.LifeOS.mandala && typeof window.LifeOS.mandala.recalculateMandalaRollups === 'function') {
      window.LifeOS.mandala.recalculateMandalaRollups({ silent: true });
    }

    const today = toDateStr();
    const win = getDateWindow(days, today);
    const state = window.LifeOS.getState();

    // 1. Tasks Completed in period
    const activeTasks = store.getActive('Tasks');
    const completedTasksInWindow = activeTasks.filter((t) => {
      if (!t.completed) return false;
      const doneDate = (t.completedAt && t.completedAt.slice(0, 10))
        || (t.updatedAt && t.updatedAt.slice(0, 10))
        || t.dueDate
        || '';
      return win.dateSet.has(doneDate);
    });
    const openTaskCount = activeTasks.filter((t) => !t.completed).length;

    // 2. Habit Consistency % (respecting flexible weekly schedules)
    const activeHabits = store.getActive('Habits');
    let habitScheduledTotal = 0;
    let habitDoneTotal = 0;
    const habitHitsById = new Map();

    activeHabits.forEach((h) => {
      const sched = new Set(store.getHabitScheduleDays(h));
      let hits = 0;
      win.dates.forEach((ds) => {
        const log = store.getHabitLog(h.id, ds);
        const done = Boolean(log && log.completed);
        if (sched.has(parseLocalDate(ds).getDay())) {
          habitScheduledTotal++;
          if (done) {
            habitDoneTotal++;
            hits++;
          }
        } else if (done) {
          hits++;
        }
      });
      habitHitsById.set(h.id, hits);
    });

    const habitPct = habitScheduledTotal > 0
      ? Math.round((habitDoneTotal / habitScheduledTotal) * 100)
      : null;

    // 3. Focus Time Logged
    const sessions = readFocusSessions()
      .filter((s) => s && s.date && win.dateSet.has(s.date))
      .sort((a, b) => String(b.completedAt || b.date).localeCompare(String(a.completedAt || a.date)));
    const focusMinutes = sessions.reduce((sum, s) => sum + (Number(s.minutes) || 0), 0);

    // 4. Average Mood & Energy + Daily Trend Points
    const journalByDate = new Map();
    store.getActive('JournalMeta').forEach((j) => {
      if (j.date && win.dateSet.has(j.date)) journalByDate.set(j.date, j);
    });

    let moodSum = 0;
    let moodCount = 0;
    let energySum = 0;
    let energyCount = 0;
    const trendPoints = win.dates.map((ds) => {
      const j = journalByDate.get(ds);
      const mood = j && j.mood !== '' && j.mood !== null && j.mood !== undefined ? Number(j.mood) : null;
      const energy = j && j.energy !== '' && j.energy !== null && j.energy !== undefined ? Number(j.energy) : null;
      const validMood = mood !== null && !Number.isNaN(mood) && mood >= 1 && mood <= 5 ? mood : null;
      const validEnergy = energy !== null && !Number.isNaN(energy) && energy >= 1 && energy <= 5 ? energy : null;
      if (validMood !== null) { moodSum += validMood; moodCount++; }
      if (validEnergy !== null) { energySum += validEnergy; energyCount++; }
      return { date: ds, mood: validMood, energy: validEnergy };
    });

    const avgMood = moodCount > 0 ? moodSum / moodCount : null;
    const avgEnergy = energyCount > 0 ? energySum / energyCount : null;
    const journalEntriesCount = journalByDate.size;

    // 5. Ranked 8-Pillar Momentum
    const pillars = state.Mandala
      .filter((c) => c.type === 'pillar')
      .sort((a, b) => Number(a.pillarIndex) - Number(b.pillarIndex));

    const pillarRows = pillars.map((p) => {
      const pIdx = Number(p.pillarIndex);
      const cellIds = new Set([p.cellId]);
      for (let g = 0; g < 8; g++) cellIds.add(`p${pIdx}_g${g}`);

      const linkedTasksDone = completedTasksInWindow.filter((t) => cellIds.has(t.mandalaGoalId)).length;
      const linkedHabitHits = activeHabits
        .filter((h) => cellIds.has(h.mandalaGoalId))
        .reduce((sum, h) => sum + (habitHitsById.get(h.id) || 0), 0);

      return {
        cellId: p.cellId,
        pillarIndex: pIdx,
        title: p.title || `Pillar ${pIdx + 1}`,
        color: safeColor(p.color, '#059669'),
        progressPct: Number(p.progressPct) || 0,
        linkedTasksDone,
        linkedHabitHits,
        activityScore: linkedTasksDone + linkedHabitHits,
      };
    }).sort((a, b) => {
      if (b.progressPct !== a.progressPct) return b.progressPct - a.progressPct;
      if (b.activityScore !== a.activityScore) return b.activityScore - a.activityScore;
      return a.pillarIndex - b.pillarIndex;
    });

    return {
      today,
      days,
      startDate: win.startDate,
      endDate: win.endDate,
      tasksDone: completedTasksInWindow.length,
      openTaskCount,
      habitPct,
      habitDoneTotal,
      habitScheduledTotal,
      focusMinutes,
      focusSessions: sessions,
      avgMood,
      avgEnergy,
      moodCount,
      energyCount,
      journalEntriesCount,
      trendPoints,
      pillarRows,
    };
  }

  // --------------------------------------------------------------------------
  // INLINE SVG MOOD & ENERGY TREND CHART
  // --------------------------------------------------------------------------
  function renderTrendSvg(points) {
    const hasAny = points.some((p) => p.mood !== null || p.energy !== null);
    if (!hasAny) {
      return `
        <div class="empty-state" style="padding:28px 16px;">
          <h3>No mood or energy logs in this window</h3>
          <p>Log daily ratings on Today or in Journal to see your trend curve.</p>
        </div>
      `;
    }

    const W = 640;
    const H = 190;
    const padL = 28;
    const padR = 16;
    const padT = 18;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const n = points.length;

    const xFor = (i) => (n <= 1 ? padL + plotW / 2 : padL + (i / (n - 1)) * plotW);
    const yFor = (val) => padT + ((5 - val) / 4) * plotH;

    // Build segmented polylines so missing days leave crisp gaps instead of dropping to 0
    const buildSegments = (field) => {
      const segs = [];
      let current = [];
      points.forEach((pt, i) => {
        if (pt[field] !== null) {
          current.push(`${xFor(i).toFixed(1)},${yFor(pt[field]).toFixed(1)}`);
        } else if (current.length > 0) {
          if (current.length > 1) segs.push(current.join(' '));
          current = [];
        }
      });
      if (current.length > 1) segs.push(current.join(' '));
      return segs;
    };

    const gridLevels = [5, 4, 3, 2, 1];
    const gridHtml = gridLevels.map((lvl) => {
      const y = yFor(lvl).toFixed(1);
      const showLabel = lvl === 5 || lvl === 3 || lvl === 1;
      return `
        <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--border-subtle)" stroke-width="1" ${lvl === 3 ? 'stroke-dasharray="3 3"' : ''}/>
        ${showLabel ? `<text x="${padL - 8}" y="${(Number(y) + 4).toFixed(1)}" text-anchor="end" fill="var(--text-subtle)" font-size="10" font-family="var(--font-mono)">${lvl}</text>` : ''}
      `;
    }).join('');

    const moodSegs = buildSegments('mood')
      .map((pts) => `<polyline fill="none" stroke="var(--accent)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" points="${pts}"/>`)
      .join('');
    const energySegs = buildSegments('energy')
      .map((pts) => `<polyline fill="none" stroke="var(--warning)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="4 3" points="${pts}"/>`)
      .join('');

    const moodDots = points.map((pt, i) => (
      pt.mood !== null
        ? `<circle cx="${xFor(i).toFixed(1)}" cy="${yFor(pt.mood).toFixed(1)}" r="3.6" fill="var(--accent)" stroke="var(--bg-surface)" stroke-width="1.5"><title>${escapeHtml(pt.date)} — Mood: ${pt.mood}/5</title></circle>`
        : ''
    )).join('');

    const energyDots = points.map((pt, i) => (
      pt.energy !== null
        ? `<circle cx="${xFor(i).toFixed(1)}" cy="${yFor(pt.energy).toFixed(1)}" r="3.2" fill="var(--warning)" stroke="var(--bg-surface)" stroke-width="1.5"><title>${escapeHtml(pt.date)} — Energy: ${pt.energy}/5</title></circle>`
        : ''
    )).join('');

    const firstLabel = points[0].date.slice(5);
    const midIdx = Math.floor((n - 1) / 2);
    const midLabel = points[midIdx].date.slice(5);
    const lastLabel = points[n - 1].date.slice(5);

    const xLabels = `
      <text x="${padL}" y="${H - 8}" text-anchor="start" fill="var(--text-subtle)" font-size="10" font-family="var(--font-mono)">${escapeHtml(firstLabel)}</text>
      <text x="${xFor(midIdx).toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="var(--text-subtle)" font-size="10" font-family="var(--font-mono)">${escapeHtml(midLabel)}</text>
      <text x="${W - padR}" y="${H - 8}" text-anchor="end" fill="var(--text-subtle)" font-size="10" font-family="var(--font-mono)">${escapeHtml(lastLabel)}</text>
    `;

    return `
      <div class="trend-chart-wrap">
        <svg viewBox="0 0 ${W} ${H}" class="trend-svg" role="img" aria-label="Mood and energy trend over the selected period">
          ${gridHtml}
          ${energySegs}
          ${moodSegs}
          ${energyDots}
          ${moodDots}
          ${xLabels}
        </svg>
      </div>
      <div class="trend-legend">
        <span class="trend-legend-item"><span class="trend-swatch" style="background:var(--accent);"></span>Mood</span>
        <span class="trend-legend-item"><span class="trend-swatch" style="background:var(--warning);"></span>Energy</span>
      </div>
    `;
  }

  // --------------------------------------------------------------------------
  // SAVE REVIEW SUMMARY TO TODAY'S JOURNAL & GOOGLE DOC
  // --------------------------------------------------------------------------
  function saveReviewToJournal(m) {
    const label = m.days === 7 ? 'Weekly Review' : 'Monthly Review';
    const tag = m.days === 7 ? 'weekly-review' : 'monthly-review';
    const topPillars = m.pillarRows
      .slice(0, 3)
      .map((p, idx) => `${idx + 1}. ${p.title}: ${p.progressPct}% (${p.linkedTasksDone} tasks, ${p.linkedHabitHits} habit logs)`)
      .join('\n');

    const lines = [
      `[${label}: ${m.startDate} to ${m.endDate}]`,
      `- Tasks completed: ${m.tasksDone}`,
      `- Habit consistency: ${m.habitPct !== null ? `${m.habitPct}% (${m.habitDoneTotal}/${m.habitScheduledTotal})` : 'No scheduled habits'}`,
      `- Focus time logged: ${formatDuration(m.focusMinutes)} (${m.focusSessions.length} session${m.focusSessions.length === 1 ? '' : 's'})`,
      `- Avg Mood / Energy: ${m.avgMood !== null ? m.avgMood.toFixed(1) : '—'} / ${m.avgEnergy !== null ? m.avgEnergy.toFixed(1) : '—'}`,
      'Top Pillars:',
      topPillars,
    ].join('\n');

    const today = m.today;
    const existing = store.getActive('JournalMeta').find((j) => j.date === today);
    const existingTags = existing ? safeJsonArray(existing.tagsJson).map((t) => String(t).trim().replace(/^#/, '')).filter(Boolean) : [];
    if (!existingTags.includes(tag)) existingTags.push(tag);

    const prevNotes = existing && existing.notes ? existing.notes.trim() : '';
    const nextNotes = prevNotes ? `${prevNotes}\n\n---\n\n${lines}` : lines;

    const record = existing
      ? Object.assign({}, existing, { notes: nextNotes, tagsJson: JSON.stringify(existingTags), deleted: false })
      : {
          id: `journal_${today}`,
          date: today,
          mood: '',
          energy: '',
          wins: '',
          gratitude: '',
          reflection: '',
          notes: nextNotes,
          tagsJson: JSON.stringify(existingTags),
          photoDriveUrl: '',
          docId: '',
          deleted: false,
        };

    store.upsertRecord('JournalMeta', record);
    ui.toast(`${label} appended to today's Journal & queued for Google Docs sync`, 'success', 5000, {
      label: 'Open Journal',
      onClick: () => {
        window.LifeOS.selectedJournalDate = today;
        ui.navigateTo('journal');
      },
    });
  }

  // --------------------------------------------------------------------------
  // RENDER: REVIEW VIEW
  // --------------------------------------------------------------------------
  function renderReviewView() {
    const container = document.getElementById('view-review');
    if (!container) return;

    const m = computeMetrics(rangeDays);
    const avgMoodStr = m.avgMood !== null ? m.avgMood.toFixed(1) : '—';
    const avgEnergyStr = m.avgEnergy !== null ? m.avgEnergy.toFixed(1) : '—';
    const dailyTaskAvg = (m.tasksDone / m.days).toFixed(1);

    container.innerHTML = `
      <div class="view-header">
        <div>
          <h1>Review</h1>
          <p class="view-header-sub">
            <span class="tabular">${escapeHtml(m.startDate)}</span> → <span class="tabular">${escapeHtml(m.endDate)}</span>
            • Live local analytics across Tasks, Habits, Focus &amp; Journal
          </p>
        </div>
        <div class="view-header-actions">
          <div class="segmented" role="tablist" aria-label="Review period">
            <button type="button" class="seg-btn${rangeDays === 7 ? ' active' : ''}" data-review-range="7">Last 7 Days</button>
            <button type="button" class="seg-btn${rangeDays === 30 ? ' active' : ''}" data-review-range="30">Last 30 Days</button>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="saveReviewDocBtn">Save Review to Journal &amp; Doc</button>
        </div>
      </div>

      <!-- KPI Strip (Monospace) -->
      <div class="review-kpi-grid">
        <div class="review-kpi">
          <span class="review-kpi-label">Tasks Completed</span>
          <span class="review-kpi-value tabular">${m.tasksDone}</span>
          <span class="review-kpi-sub"><span class="tabular">${dailyTaskAvg}</span>/day • <span class="tabular">${m.openTaskCount}</span> open</span>
        </div>

        <div class="review-kpi">
          <span class="review-kpi-label">Habit Consistency</span>
          <span class="review-kpi-value tabular">${m.habitPct !== null ? `${m.habitPct}%` : '—'}</span>
          <span class="review-kpi-sub">${m.habitScheduledTotal > 0 ? `<span class="tabular">${m.habitDoneTotal}/${m.habitScheduledTotal}</span> scheduled` : 'No scheduled habits'}</span>
        </div>

        <div class="review-kpi">
          <span class="review-kpi-label">Focus Time</span>
          <span class="review-kpi-value tabular">${formatDuration(m.focusMinutes)}</span>
          <span class="review-kpi-sub"><span class="tabular">${m.focusSessions.length}</span> session${m.focusSessions.length === 1 ? '' : 's'} logged</span>
        </div>

        <div class="review-kpi">
          <span class="review-kpi-label">Avg Mood / Energy</span>
          <span class="review-kpi-value tabular">${avgMoodStr} / ${avgEnergyStr}</span>
          <span class="review-kpi-sub"><span class="tabular">${m.journalEntriesCount}</span> journal entr${m.journalEntriesCount === 1 ? 'y' : 'ies'}</span>
        </div>
      </div>

      <div class="review-grid">
        <!-- Ranked 8-Pillar Momentum -->
        <div class="card review-col-6">
          <div class="card-header">
            <div>
              <h2 class="card-title">Pillar Momentum</h2>
              <p class="card-subtitle">Ranked by Mandala progress &amp; completed work</p>
            </div>
          </div>
          <div class="pillar-rank-list">
            ${m.pillarRows.map((p, idx) => `
              <button type="button" class="pillar-rank-row" data-review-pillar="${escapeHtml(p.cellId)}" style="width:100%;text-align:left;">
                <div class="pillar-rank-top">
                  <span class="pillar-rank-name">
                    <span class="tabular" style="font-size:11px;color:var(--text-subtle);min-width:16px;">${idx + 1}.</span>
                    <span class="chip-dot" style="background:${escapeHtml(p.color)};width:8px;height:8px;"></span>
                    <span>${escapeHtml(p.title)}</span>
                  </span>
                  <span class="pillar-rank-stats tabular">${p.linkedTasksDone}t · ${p.linkedHabitHits}h · <strong>${p.progressPct}%</strong></span>
                </div>
                <div class="pillar-rank-track">
                  <div class="pillar-rank-fill" style="width:${Math.min(100, p.progressPct)}%;background:${escapeHtml(p.color)};"></div>
                </div>
              </button>
            `).join('')}
          </div>
        </div>

        <!-- Mood & Energy Trend SVG -->
        <div class="card review-col-6">
          <div class="card-header">
            <div>
              <h2 class="card-title">Mood &amp; Energy Trend</h2>
              <p class="card-subtitle">1–5 scale across the last ${m.days} days</p>
            </div>
          </div>
          ${renderTrendSvg(m.trendPoints)}
        </div>

        <!-- Recent Focus Sessions -->
        <div class="card review-col-12">
          <div class="card-header">
            <div>
              <h2 class="card-title">Focus Sessions (${m.focusSessions.length})</h2>
              <p class="card-subtitle">Completed deep-work blocks stored offline in this browser</p>
            </div>
            ${window.LifeOS.focus ? `<button type="button" class="btn btn-secondary btn-sm" id="reviewStartFocusBtn">Start 25m Focus</button>` : ''}
          </div>
          ${m.focusSessions.length > 0
            ? `<div class="task-list">
                ${m.focusSessions.slice(0, 12).map((s) => `
                  <div class="timeline-item" style="align-items:center;">
                    <div class="timeline-time tabular" style="width:78px;">${escapeHtml(s.date)}</div>
                    <div class="timeline-bar" style="height:24px;background:var(--accent);"></div>
                    <div class="timeline-body">
                      <div class="timeline-title">${escapeHtml(s.title || 'Focus Session')}</div>
                    </div>
                    <span class="chip tabular">${formatDuration(s.minutes)}</span>
                  </div>
                `).join('')}
              </div>`
            : `<div class="empty-state" style="padding:22px 16px;">
                <h3>No focus sessions logged yet</h3>
                <p>Hit the play button on any task or pick a preset (25m / 50m / 90m) on Today to start tracking deep work.</p>
              </div>`}
        </div>
      </div>
    `;

    container.querySelectorAll('[data-review-range]').forEach((btn) => {
      btn.addEventListener('click', () => {
        rangeDays = Number(btn.dataset.reviewRange) === 30 ? 30 : 7;
        renderReviewView();
      });
    });

    container.querySelector('#saveReviewDocBtn')?.addEventListener('click', () => saveReviewToJournal(m));
    container.querySelector('#reviewStartFocusBtn')?.addEventListener('click', () => {
      window.LifeOS.focus?.start(25, '', 'Deep Focus');
    });

    container.querySelectorAll('[data-review-pillar]').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.LifeOS.mandala?.openMandalaDrawer(btn.dataset.reviewPillar);
      });
    });
  }

  // Re-render live if a focus session finishes while user is viewing Review
  window.addEventListener('lifeos:focus-session-logged', () => {
    if (document.getElementById('view-review')?.classList.contains('active')) {
      renderReviewView();
    }
  });

  ui.registerViewRenderer('review', renderReviewView);
  window.LifeOS.review = { renderReviewView, readFocusSessions, formatDuration };
})();
