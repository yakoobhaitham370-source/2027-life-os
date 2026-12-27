/**
 * ============================================================================
 * 2027 Life OS — Calendar & Two-Way Google Calendar Sync (Phase 3)
 * - Month, Week, and Day views
 * - Combines Google Calendar events, App events, time-blocked Tasks,
 *   habit completion heat dots, and Journal entry indicators
 * - Event Create / Edit / Delete modal synced to Google Calendar via Code.gs
 * ============================================================================
 */
(() => {
  'use strict';

  const { store, sync, ui, utils } = window.LifeOS;
  const { escapeHtml, uid, toDateStr, parseLocalDate, addDays, formatTime12 } = utils;

  const DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  let calMode = 'month'; // 'month' | 'week' | 'day'
  let anchorDate = toDateStr(); // current viewed date
  let selectedDate = toDateStr(); // selected day in month agenda

  // --------------------------------------------------------------------------
  // DATA AGGREGATION PER DAY
  // --------------------------------------------------------------------------
  function getDaySnapshot(dateStr) {
    const events = store.getActive('CalendarEvents')
      .filter((e) => e.date === dateStr)
      .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));

    const allTasks = store.getActive('Tasks').filter((t) => t.dueDate === dateStr);
    const timedTasks = allTasks
      .filter((t) => Boolean(t.startTime))
      .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
    const untimedTasks = allTasks.filter((t) => !t.startTime);

    const habits = store.getActive('Habits').filter((h) => store.isHabitScheduledOn(h, dateStr));
    const habitsDone = habits.filter((h) => {
      const log = store.getHabitLog(h.id, dateStr);
      return Boolean(log && log.completed);
    }).length;
    const habitRatio = habits.length > 0 ? habitsDone / habits.length : null;

    const journal = store.getActive('JournalMeta').find((j) => j.date === dateStr) || null;
    const hasJournal = Boolean(
      journal && (
        journal.mood || journal.energy ||
        (journal.wins && journal.wins.trim()) ||
        (journal.gratitude && journal.gratitude.trim()) ||
        (journal.reflection && journal.reflection.trim()) ||
        (journal.notes && journal.notes.trim()) ||
        journal.photoDriveUrl
      )
    );

    return {
      dateStr,
      events,
      timedTasks,
      untimedTasks,
      habitsTotal: habits.length,
      habitsDone,
      habitRatio,
      journal,
      hasJournal,
    };
  }

  function getHabitHeatClass(ratio) {
    if (ratio === null) return '';
    if (ratio >= 1) return 'heat-full';
    if (ratio >= 0.5) return 'heat-mid';
    if (ratio > 0) return 'heat-low';
    return 'heat-none';
  }

  function getPeriodLabel() {
    const d = parseLocalDate(anchorDate);
    if (calMode === 'month') {
      return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    }
    if (calMode === 'week') {
      const startStr = getWeekStart(anchorDate);
      const endStr = addDays(startStr, 6);
      const s = parseLocalDate(startStr);
      const e = parseLocalDate(endStr);
      const sLbl = s.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const eLbl = e.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
      return `${sLbl} – ${eLbl}`;
    }
    return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  }

  function getWeekStart(dateStr) {
    const d = parseLocalDate(dateStr);
    return addDays(dateStr, -d.getDay());
  }

  function shiftAnchor(dir) {
    if (calMode === 'month') {
      const d = parseLocalDate(anchorDate);
      d.setDate(1);
      d.setMonth(d.getMonth() + dir);
      anchorDate = toDateStr(d);
    } else if (calMode === 'week') {
      anchorDate = addDays(anchorDate, dir * 7);
    } else {
      anchorDate = addDays(anchorDate, dir);
      selectedDate = anchorDate;
    }
    renderCalendarView();
  }

  function getSyncWindowForAnchor() {
    const d = parseLocalDate(anchorDate);
    const start = new Date(d.getFullYear(), d.getMonth(), 1);
    start.setDate(start.getDate() - 14);
    const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    end.setDate(end.getDate() + 14);
    return { startDate: toDateStr(start), endDate: toDateStr(end) };
  }

  // --------------------------------------------------------------------------
  // RENDER: CALENDAR SHELL
  // --------------------------------------------------------------------------
  function renderCalendarView() {
    const container = document.getElementById('view-calendar');
    if (!container) return;

    const today = toDateStr();

    container.innerHTML = `
      <div class="view-header">
        <div>
          <h1>Calendar</h1>
          <p class="view-header-sub">Two-way Google Calendar sync, time-blocked tasks, habit heat dots &amp; journal markers</p>
        </div>
        <div class="view-header-actions">
          <button type="button" class="btn btn-secondary btn-sm" id="calSyncGoogleBtn">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" data-sync-icon><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>
            Sync Calendar
          </button>
          <button type="button" class="btn btn-primary btn-sm" id="calNewEventBtn">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 5v14M5 12h14"/></svg>
            New Event
          </button>
        </div>
      </div>

      <div class="card cal-card">
        <div class="cal-toolbar">
          <div class="cal-nav-group">
            <button type="button" class="icon-btn sm bordered" id="calPrevBtn" aria-label="Previous period">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m15 18-6-6 6-6"/></svg>
            </button>
            <button type="button" class="btn btn-secondary btn-sm" id="calTodayBtn">Today</button>
            <button type="button" class="icon-btn sm bordered" id="calNextBtn" aria-label="Next period">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 18 6-6-6-6"/></svg>
            </button>
            <h2 class="cal-period-label">${escapeHtml(getPeriodLabel())}</h2>
          </div>

          <div class="segmented" role="tablist">
            ${['month', 'week', 'day'].map((m) => `
              <button type="button" class="seg-btn${calMode === m ? ' active' : ''}" data-cal-mode="${m}">
                ${m.charAt(0).toUpperCase() + m.slice(1)}
              </button>
            `).join('')}
          </div>
        </div>

        <div class="cal-legend">
          <span class="cal-legend-item"><span class="cal-dot google"></span>Google Event</span>
          <span class="cal-legend-item"><span class="cal-dot app"></span>App Event</span>
          <span class="cal-legend-item"><span class="cal-dot task"></span>Task</span>
          <span class="cal-legend-item"><span class="cal-dot habit"></span>Habits</span>
          <span class="cal-legend-item"><span class="cal-dot journal"></span>Journal</span>
        </div>

        ${calMode === 'month' ? renderMonthHtml(today) : ''}
        ${calMode === 'week' ? renderWeekHtml(today) : ''}
        ${calMode === 'day' ? renderDayHtml(anchorDate, today) : ''}
      </div>

      ${calMode === 'month' ? `
        <div class="card" style="margin-top:16px;">
          ${renderAgendaPanelHtml(selectedDate)}
        </div>
      ` : ''}
    `;

    bindCalendarEvents(container);
  }

  function renderMonthHtml(today) {
    const d = parseLocalDate(anchorDate);
    const year = d.getFullYear();
    const month = d.getMonth();
    const firstDow = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const totalCells = Math.ceil((firstDow + daysInMonth) / 7) * 7;

    let cellsHtml = DAYS_SHORT.map((name) => `<div class="cal-dow">${name}</div>`).join('');

    for (let i = 0; i < totalCells; i++) {
      const cellDate = new Date(year, month, 1 - firstDow + i);
      const ds = toDateStr(cellDate);
      const inMonth = cellDate.getMonth() === month;
      const isToday = ds === today;
      const isSelected = ds === selectedDate;
      const snap = getDaySnapshot(ds);
      const heatCls = getHabitHeatClass(snap.habitRatio);

      const previewItems = [
        ...snap.events.map((e) => ({ cls: e.source === 'google' ? 'google' : 'app', label: e.title, time: e.startTime })),
        ...snap.timedTasks.map((t) => ({ cls: 'task', label: t.title, time: t.startTime })),
      ];
      const shown = previewItems.slice(0, 2);
      const extra = previewItems.length - shown.length;

      cellsHtml += `
        <button type="button" class="cal-day-cell${inMonth ? '' : ' outside'}${isToday ? ' today' : ''}${isSelected ? ' selected' : ''}" data-select-date="${ds}">
          <div class="cal-day-top">
            <span class="cal-day-num tabular">${cellDate.getDate()}</span>
            <span class="cal-indicators">
              ${snap.hasJournal ? '<span class="cal-dot journal" title="Journal entry"></span>' : ''}
              ${heatCls ? `<span class="cal-dot ${heatCls}" title="Habits: ${snap.habitsDone}/${snap.habitsTotal}"></span>` : ''}
            </span>
          </div>
          <div class="cal-day-pills">
            ${shown.map((p) => `<span class="cal-mini-pill rtl-safe ${p.cls}" dir="auto">${escapeHtml(p.label)}</span>`).join('')}
            ${extra > 0 ? `<span class="cal-mini-more tabular">+${extra} more</span>` : ''}
          </div>
        </button>
      `;
    }

    return `<div class="cal-month-grid">${cellsHtml}</div>`;
  }

  function renderWeekHtml(today) {
    const startStr = getWeekStart(anchorDate);
    let cols = '';

    for (let i = 0; i < 7; i++) {
      const ds = addDays(startStr, i);
      const d = parseLocalDate(ds);
      const isToday = ds === today;
      const snap = getDaySnapshot(ds);
      const heatCls = getHabitHeatClass(snap.habitRatio);

      const items = [
        ...snap.events.map((e) => ({
          kind: e.source === 'google' ? 'google' : 'app',
          id: e.id,
          time: e.startTime,
          title: e.title,
        })),
        ...snap.timedTasks.map((t) => ({
          kind: 'task',
          id: t.id,
          time: t.startTime,
          title: t.title,
          done: t.completed,
        })),
      ].sort((a, b) => (a.time || '').localeCompare(b.time || ''));

      cols += `
        <div class="cal-week-col${isToday ? ' today' : ''}">
          <div class="cal-week-head" data-open-day="${ds}">
            <div>
              <div class="cal-week-dow">${DAYS_SHORT[d.getDay()]}</div>
              <div class="cal-week-num tabular">${d.getDate()}</div>
            </div>
            <div class="cal-indicators">
              ${snap.hasJournal ? '<span class="cal-dot journal" title="Journal entry"></span>' : ''}
              ${heatCls ? `<span class="cal-dot ${heatCls}" title="Habits ${snap.habitsDone}/${snap.habitsTotal}"></span>` : ''}
            </div>
          </div>
          <div class="cal-week-items">
            ${items.length > 0
              ? items.map((it) => `
                <button type="button" class="cal-week-item ${it.kind}" ${it.kind === 'task' ? `data-cal-edit-task="${escapeHtml(it.id)}"` : `data-cal-edit-event="${escapeHtml(it.id)}"`}>
                  ${it.time ? `<span class="cal-week-time tabular">${escapeHtml(formatTime12(it.time))}</span>` : '<span class="cal-week-time">All day</span>'}
                  <span class="cal-week-title rtl-safe" dir="auto" style="${it.done ? 'text-decoration:line-through;opacity:0.65;' : ''}">${escapeHtml(it.title)}</span>
                </button>
              `).join('')
              : '<span class="cal-week-empty">—</span>'}
          </div>
        </div>
      `;
    }

    return `<div class="cal-week-scroll"><div class="cal-week-grid">${cols}</div></div>`;
  }

  function renderDayHtml(dateStr, today) {
    return renderAgendaPanelHtml(dateStr, { showDateHeader: false, isToday: dateStr === today });
  }

  function renderAgendaPanelHtml(dateStr, opts = {}) {
    const snap = getDaySnapshot(dateStr);
    const d = parseLocalDate(dateStr);
    const label = d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    const heatCls = getHabitHeatClass(snap.habitRatio);

    const timeline = [
      ...snap.events.map((e) => ({
        kind: e.source === 'google' ? 'google' : 'app',
        id: e.id,
        startTime: e.startTime || '',
        endTime: e.endTime || '',
        title: e.title,
        notes: e.notes || '',
        meta: e.source === 'google' ? 'Google Calendar' : 'App Event',
      })),
      ...snap.timedTasks.map((t) => ({
        kind: 'task',
        id: t.id,
        startTime: t.startTime || '',
        endTime: t.endTime || '',
        title: t.title,
        meta: t.completed ? 'Task • Completed' : 'Time-blocked Task',
        completed: t.completed,
      })),
    ].sort((a, b) => {
      if (!a.startTime && b.startTime) return -1;
      if (a.startTime && !b.startTime) return 1;
      return (a.startTime || '').localeCompare(b.startTime || '');
    });

    const allDayItems = timeline.filter((it) => !it.startTime);
    const timedItems = timeline.filter((it) => Boolean(it.startTime));
    const hourBuckets = new Map();
    let minHour = 6;
    let maxHour = 22;

    timedItems.forEach((it) => {
      const m = String(it.startTime).match(/^(\d{1,2}):(\d{2})/);
      const h = m ? Math.min(23, Math.max(0, parseInt(m[1], 10))) : 9;
      if (h < minHour) minHour = h;
      if (h > maxHour) maxHour = h;
      if (!hourBuckets.has(h)) hourBuckets.set(h, []);
      hourBuckets.get(h).push(it);
    });

    const formatHourLabel = (h) => {
      const suffix = h >= 12 ? 'PM' : 'AM';
      const hr12 = h % 12 === 0 ? 12 : h % 12;
      return `${hr12}:00 ${suffix}`;
    };

    const padHour = (h) => `${String(h).padStart(2, '0')}:00`;

    let axisRowsHtml = '';
    for (let h = minHour; h <= maxHour; h++) {
      const slotItems = hourBuckets.get(h) || [];
      axisRowsHtml += `
        <div class="cal-axis-row${slotItems.length > 0 ? ' has-items' : ''}">
          <div class="cal-axis-hour tabular">${formatHourLabel(h)}</div>
          <div class="cal-axis-slot">
            ${slotItems.length > 0
              ? slotItems.map((it) => `
                  <button type="button" class="cal-axis-event ${escapeHtml(it.kind)}" ${it.kind === 'task' ? `data-cal-edit-task="${escapeHtml(it.id)}"` : `data-cal-edit-event="${escapeHtml(it.id)}"`}>
                    <div class="cal-axis-event-time tabular">${escapeHtml(formatTime12(it.startTime))}${it.endTime ? '–' + escapeHtml(formatTime12(it.endTime)) : ''}</div>
                    <div class="cal-axis-event-body">
                      <div class="timeline-title rtl-safe bidi-auto" dir="auto" style="${it.completed ? 'text-decoration:line-through;opacity:0.65;' : ''}">${escapeHtml(it.title)}</div>
                      <div class="timeline-meta">${escapeHtml(it.meta)}${it.notes ? ' • ' + escapeHtml(it.notes.slice(0, 60)) : ''}</div>
                    </div>
                  </button>
                `).join('')
              : `<button type="button" class="cal-axis-empty-btn" data-cal-add-slot="${dateStr}" data-cal-slot-time="${padHour(h)}" aria-label="Add event at ${formatHourLabel(h)}">+ Add at ${formatHourLabel(h)}</button>`}
          </div>
        </div>
      `;
    }

    return `
      <div class="agenda-header">
        <div>
          ${opts.showDateHeader !== false ? `<h3 style="font-size:16px;font-weight:800;">${escapeHtml(label)}</h3>` : ''}
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:4px;">
            ${snap.habitsTotal > 0 ? `<span class="chip"><span class="cal-dot ${heatCls}"></span>Habits ${snap.habitsDone}/${snap.habitsTotal}</span>` : ''}
            ${snap.hasJournal ? `<button type="button" class="chip" data-cal-open-journal="${dateStr}" style="cursor:pointer;"><span class="cal-dot journal"></span>Journal Entry${snap.journal.mood ? ` • Mood ${snap.journal.mood}/5` : ''}</button>` : ''}
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn btn-secondary btn-sm" data-cal-add-task="${dateStr}">+ Task</button>
          <button type="button" class="btn btn-primary btn-sm" data-cal-add-event="${dateStr}">+ Event</button>
          <button type="button" class="btn btn-ghost btn-sm" data-cal-open-journal="${dateStr}">Journal →</button>
        </div>
      </div>

      ${allDayItems.length > 0 ? `
        <div class="cal-allday-band">
          <div class="cal-axis-hour">All day</div>
          <div class="cal-allday-items">
            ${allDayItems.map((it) => `
              <button type="button" class="cal-axis-event ${escapeHtml(it.kind)}" ${it.kind === 'task' ? `data-cal-edit-task="${escapeHtml(it.id)}"` : `data-cal-edit-event="${escapeHtml(it.id)}"`}>
                <div class="cal-axis-event-body">
                  <div class="timeline-title rtl-safe bidi-auto" dir="auto" style="${it.completed ? 'text-decoration:line-through;opacity:0.65;' : ''}">${escapeHtml(it.title)}</div>
                  <div class="timeline-meta">${escapeHtml(it.meta)}</div>
                </div>
              </button>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <div class="cal-time-axis" role="list" aria-label="Hourly day schedule">
        ${axisRowsHtml}
      </div>

      ${snap.untimedTasks.length > 0 ? `
        <div style="margin-top:16px;">
          <div class="task-group-title" style="margin:0 0 8px;">Unscheduled Tasks Due (${snap.untimedTasks.length})</div>
          <div class="task-list">
            ${snap.untimedTasks.map((t) => `
              <button type="button" class="task-row" style="width:100%;text-align:left;display:flex;align-items:center;gap:10px;" data-cal-edit-task="${escapeHtml(t.id)}">
                <span class="cal-dot task"></span>
                <span class="rtl-safe bidi-auto" dir="auto" style="flex:1;font-weight:600;${t.completed ? 'text-decoration:line-through;opacity:0.6;' : ''}">${escapeHtml(t.title)}</span>
                <span class="chip">${escapeHtml(t.priority || 'medium')}</span>
              </button>
            `).join('')}
          </div>
        </div>
      ` : ''}
    `;
  }

  function bindCalendarEvents(container) {
    container.querySelector('#calPrevBtn')?.addEventListener('click', () => shiftAnchor(-1));
    container.querySelector('#calNextBtn')?.addEventListener('click', () => shiftAnchor(1));
    container.querySelector('#calTodayBtn')?.addEventListener('click', () => {
      anchorDate = toDateStr();
      selectedDate = anchorDate;
      renderCalendarView();
    });

    container.querySelectorAll('[data-cal-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        calMode = btn.dataset.calMode;
        if (calMode === 'day') anchorDate = selectedDate;
        renderCalendarView();
      });
    });

    container.querySelector('#calSyncGoogleBtn')?.addEventListener('click', () => {
      const win = getSyncWindowForAnchor();
      sync.syncNow({ syncCalendar: true, startDate: win.startDate, endDate: win.endDate });
    });

    container.querySelector('#calNewEventBtn')?.addEventListener('click', () => openEventModal(null, { date: selectedDate }));

    container.querySelectorAll('[data-select-date]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedDate = btn.dataset.selectDate;
        anchorDate = selectedDate;
        renderCalendarView();
      });
    });

    container.querySelectorAll('[data-open-day]').forEach((el) => {
      el.addEventListener('click', () => {
        selectedDate = el.dataset.openDay;
        anchorDate = selectedDate;
        calMode = 'day';
        renderCalendarView();
      });
    });

    container.querySelectorAll('[data-cal-add-event]').forEach((btn) => {
      btn.addEventListener('click', () => openEventModal(null, { date: btn.dataset.calAddEvent }));
    });
    container.querySelectorAll('[data-cal-add-slot]').forEach((btn) => {
      btn.addEventListener('click', () => openEventModal(null, {
        date: btn.dataset.calAddSlot,
        startTime: btn.dataset.calSlotTime || '',
      }));
    });
    container.querySelectorAll('[data-cal-add-task]').forEach((btn) => {
      btn.addEventListener('click', () => ui.openTaskModal(null, { dueDate: btn.dataset.calAddTask }));
    });
    container.querySelectorAll('[data-cal-edit-event]').forEach((btn) => {
      btn.addEventListener('click', () => openEventModal(btn.dataset.calEditEvent));
    });
    container.querySelectorAll('[data-cal-edit-task]').forEach((btn) => {
      btn.addEventListener('click', () => ui.openTaskModal(btn.dataset.calEditTask));
    });
    container.querySelectorAll('[data-cal-open-journal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.LifeOS.selectedJournalDate = btn.dataset.calOpenJournal;
        ui.navigateTo('journal');
      });
    });
  }

  // --------------------------------------------------------------------------
  // CALENDAR EVENT MODAL (Create / Edit / Delete)
  // --------------------------------------------------------------------------
  function ensureEventModal() {
    let modal = document.getElementById('eventModal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'eventModal';
    modal.className = 'modal-backdrop hidden';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.innerHTML = `
      <div class="modal">
        <div class="modal-header">
          <h2 id="eventModalTitle">New Event</h2>
          <button type="button" class="icon-btn sm" id="closeEventModalBtn" aria-label="Close event modal">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </div>
        <form id="eventForm" class="modal-body" autocomplete="off">
          <input type="hidden" id="evId" />
          <div id="evSourceNotice" class="notice-banner hidden"></div>

          <div class="field">
            <label for="evTitle">Event Title</label>
            <input id="evTitle" type="text" class="input" placeholder="e.g. Strategy review, Doctor visit" required maxlength="200" />
          </div>

          <div class="field-row-3">
            <div class="field">
              <label for="evDate">Date</label>
              <input id="evDate" type="date" class="input" required />
            </div>
            <div class="field">
              <label for="evStartTime">Start (blank = all day)</label>
              <input id="evStartTime" type="time" class="input" />
            </div>
            <div class="field">
              <label for="evEndTime">End Time</label>
              <input id="evEndTime" type="time" class="input" />
            </div>
          </div>

          <div class="field">
            <label for="evNotes">Notes / Location</label>
            <textarea id="evNotes" class="textarea" placeholder="Optional details synced to Google Calendar description…"></textarea>
          </div>
        </form>
        <div class="modal-footer">
          <button type="button" id="deleteEventBtn" class="btn btn-danger hidden">Delete</button>
          <div class="modal-footer-right">
            <button type="button" class="btn btn-ghost" id="cancelEventModalBtn">Cancel</button>
            <button type="submit" form="eventForm" class="btn btn-primary">Save Event</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const close = () => modal.classList.add('hidden');
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
    modal.querySelector('#closeEventModalBtn').addEventListener('click', close);
    modal.querySelector('#cancelEventModalBtn').addEventListener('click', close);

    modal.querySelector('#eventForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = modal.querySelector('#evId').value || uid('evt');
      const title = modal.querySelector('#evTitle').value.trim();
      const date = modal.querySelector('#evDate').value;
      if (!title || !date) return;
      const existing = window.LifeOS.getState().CalendarEvents.find((ev) => ev.id === id);

      store.upsertRecord('CalendarEvents', {
        id,
        googleEventId: existing ? (existing.googleEventId || '') : '',
        title,
        date,
        startTime: modal.querySelector('#evStartTime').value,
        endTime: modal.querySelector('#evEndTime').value,
        notes: modal.querySelector('#evNotes').value.trim(),
        source: existing ? (existing.source || 'app') : 'app',
        deleted: false,
      });
      close();
      ui.toast(existing ? 'Event updated (syncs to Google Calendar)' : 'Event created (syncs to Google Calendar)', 'success');
    });

    modal.querySelector('#deleteEventBtn').addEventListener('click', () => {
      const id = modal.querySelector('#evId').value;
      if (!id) return;
      store.softDeleteWithUndo('CalendarEvents', id, 'Event deleted');
      close();
    });

    return modal;
  }

  function openEventModal(eventId = null, defaults = {}) {
    const modal = ensureEventModal();
    const existing = eventId
      ? window.LifeOS.getState().CalendarEvents.find((e) => e.id === eventId)
      : null;

    modal.querySelector('#eventModalTitle').textContent = existing ? 'Edit Event' : 'New Event';
    modal.querySelector('#evId').value = existing ? existing.id : '';
    modal.querySelector('#evTitle').value = existing ? existing.title : (defaults.title || '');
    modal.querySelector('#evDate').value = existing ? existing.date : (defaults.date || toDateStr());
    modal.querySelector('#evStartTime').value = existing ? (existing.startTime || '') : (defaults.startTime || '');
    modal.querySelector('#evEndTime').value = existing ? (existing.endTime || '') : '';
    modal.querySelector('#evNotes').value = existing ? (existing.notes || '') : '';

    const notice = modal.querySelector('#evSourceNotice');
    if (existing && existing.source === 'google') {
      const isRecurring = /_\d{4}-\d{2}-\d{2}$/.test(String(existing.id || ''));
      notice.className = 'notice-banner';
      notice.textContent = isRecurring
        ? 'Synced recurring Google Calendar occurrence. Edits save locally; modify the series directly in Google Calendar.'
        : 'Synced from Google Calendar. Edits and deletions will push back to Google Calendar on the next sync.';
    } else {
      notice.className = 'notice-banner hidden';
    }

    modal.querySelector('#deleteEventBtn').classList.toggle('hidden', !existing);
    modal.classList.remove('hidden');
    setTimeout(() => modal.querySelector('#evTitle').focus(), 60);
  }

  ui.registerViewRenderer('calendar', renderCalendarView);
  window.LifeOS.calendar = { openEventModal };
})();
