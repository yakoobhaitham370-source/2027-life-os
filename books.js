/**
 * ============================================================================
 * 2027 Life OS — 52-Book Challenge (2027 Reading Tracker)
 * - KPI Strip: Finished (X/52), Pages Read, Avg Rating, 2027 Pace
 * - Segmented Filter: All | Reading | To Read | Finished + Mandala Pillar filter
 * - Dual Views: 52-Week Grid (W01-W52) & Bookshelf Cards
 * - Add / Edit Book Modal: cover upload (Drive / offline base64) or external URL,
 *   clear/reset file input, rating picker (1-5), auto-fill finishedDate
 * - Delete uses store.softDeleteWithUndo (no confirm() popups)
 * ============================================================================
 */
(() => {
  'use strict';

  const { store, ui, utils } = window.LifeOS;
  const { escapeHtml, safeColor, uid, toDateStr, formatFriendlyDate, getReadingPace } = utils;

  const STATUS_META = {
    to_read:  { label: 'To Read',  cls: 'to-read' },
    reading:  { label: 'Reading',  cls: 'reading' },
    finished: { label: 'Finished', cls: 'finished' },
  };

  let viewMode = 'grid'; // 'grid' | 'shelf'
  let statusFilter = 'all'; // 'all' | 'reading' | 'to_read' | 'finished'
  let pillarFilter = 'all'; // 'all' | '0'..'7'
  const expandedTakeaways = new Set();

  const BOOK_SUBGOAL_KEY = 'lifeos_2027_book_subgoals';

  function readBookSubGoalMap() {
    try {
      const raw = JSON.parse(localStorage.getItem(BOOK_SUBGOAL_KEY) || '{}');
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    } catch {
      return {};
    }
  }

  function writeBookSubGoalMap(map) {
    try {
      localStorage.setItem(BOOK_SUBGOAL_KEY, JSON.stringify(map || {}));
    } catch {
      // Ignore quota / privacy errors
    }
  }

  function getSubGoalsForPillar(pillarIndex) {
    if (pillarIndex === '' || pillarIndex === null || pillarIndex === undefined) return [];
    const pIdx = Number(pillarIndex);
    if (Number.isNaN(pIdx)) return [];
    return (window.LifeOS.getState().Mandala || [])
      .filter((c) => c.type === 'goal' && Number(c.pillarIndex) === pIdx)
      .sort((a, b) => Number(a.goalIndex) - Number(b.goalIndex));
  }

  function getBookSubGoal(bookId) {
    if (!bookId) return '';
    const map = readBookSubGoalMap();
    const cellId = map[bookId] || '';
    if (!cellId) return '';
    const state = window.LifeOS.getState();
    const book = (state.Books || []).find((b) => b.id === bookId);
    const cell = (state.Mandala || []).find((c) => c.cellId === cellId && c.type === 'goal');
    if (!cell) return '';
    if (book && book.pillarIndex !== '' && book.pillarIndex !== undefined && Number(book.pillarIndex) !== Number(cell.pillarIndex)) {
      return '';
    }
    return cellId;
  }

  function setBookSubGoal(bookId, cellId) {
    if (!bookId) return;
    const map = readBookSubGoalMap();
    if (cellId) map[bookId] = String(cellId);
    else delete map[bookId];
    writeBookSubGoalMap(map);
  }

  function getBooksForMandalaCell(cell) {
    if (!cell) return [];
    const activeBooks = store.getActive('Books');
    const matches = cell.type === 'pillar'
      ? activeBooks.filter((b) => b.pillarIndex !== '' && b.pillarIndex !== undefined && b.pillarIndex !== null && Number(b.pillarIndex) === Number(cell.pillarIndex))
      : cell.type === 'goal'
        ? activeBooks.filter((b) => getBookSubGoal(b.id) === cell.cellId)
        : [];
    return matches.sort((a, b) => {
      const wa = Number(a.weekNum) || 99;
      const wb = Number(b.weekNum) || 99;
      if (wa !== wb) return wa - wb;
      return String(a.title || '').localeCompare(String(b.title || ''));
    });
  }

  function getPillarBookStats(pillarIndex) {
    const pIdx = Number(pillarIndex);
    if (Number.isNaN(pIdx)) return { total: 0, finished: 0, reading: 0 };
    const list = store.getActive('Books').filter((b) => b.pillarIndex !== '' && b.pillarIndex !== undefined && b.pillarIndex !== null && Number(b.pillarIndex) === pIdx);
    return {
      total: list.length,
      finished: list.filter((b) => b.status === 'finished').length,
      reading: list.filter((b) => b.status === 'reading').length,
    };
  }

  function pillarCssVar(pillarIndex) {
    const n = Number(pillarIndex);
    if (pillarIndex === '' || pillarIndex === null || pillarIndex === undefined || Number.isNaN(n) || n < 0 || n > 7) return '';
    return `var(--pillar-${n})`;
  }

  const BOOK_CREDITED_KEY = 'los_book_mandala_credited_v1';

  function readCreditedMap() {
    try {
      const raw = JSON.parse(localStorage.getItem(BOOK_CREDITED_KEY) || '{}');
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    } catch {
      return {};
    }
  }

  function writeCreditedMap(map) {
    try {
      localStorage.setItem(BOOK_CREDITED_KEY, JSON.stringify(map || {}));
    } catch {
      // Ignore quota / privacy errors
    }
  }

  function isBookFinished(book) {
    if (!book || book.deleted) return false;
    if (book.status === 'finished') return true;
    const tot = Number(book.totalPages) || 0;
    const cur = Number(book.currentPage) || 0;
    return tot > 0 && cur >= tot;
  }

  function resolveReadingGoal(bookRecord, explicitSubGoal = '') {
    if (window.LifeOS.mandala?.resolveReadingGoalForBook) {
      return window.LifeOS.mandala.resolveReadingGoalForBook(bookRecord, explicitSubGoal);
    }
    return null;
  }

  function formatMandalaGoalLabel(goal) {
    if (!goal) return '';
    const p = getPillarByIndex(goal.pillarIndex);
    const pTitle = p && p.title ? p.title : 'Mandala';
    const gTitle = goal.title && goal.title.trim() ? goal.title.trim() : `Goal ${(Number(goal.goalIndex) || 0) + 1}`;
    return `${pTitle} · ${gTitle}`;
  }

  function creditMandalaForFinishedBook(bookId, bookRecord, explicitSubGoal = '') {
    if (!bookId) return { changed: false, alreadyCredited: false, goal: null };
    const map = readCreditedMap();
    if (map[bookId]) {
      return { changed: false, alreadyCredited: true, credit: map[bookId], goal: null };
    }
    const goal = resolveReadingGoal(bookRecord || { id: bookId }, explicitSubGoal);
    if (!goal) return { changed: false, alreadyCredited: false, goal: null };

    const hadTarget = goal.targetValue !== '' && goal.targetValue !== null && goal.targetValue !== undefined && Number(goal.targetValue) > 0;
    const target = hadTarget ? Number(goal.targetValue) : 52;
    const prevCur = Math.max(0, Number(goal.currentValue) || 0);
    const nextCur = Math.min(target, prevCur + 1);
    const appliedDelta = nextCur - prevCur;
    const nextPct = Math.min(100, Math.max(0, Math.round((nextCur / target) * 100)));
    const stamp = new Date().toISOString();

    store.upsertRecord('Mandala', {
      cellId: goal.cellId,
      currentValue: nextCur,
      targetValue: target,
      progressPct: nextPct,
      updatedAt: stamp,
    });
    if (typeof store.markDirty === 'function') {
      store.markDirty('Mandala', goal.cellId);
    }

    map[bookId] = {
      cellId: goal.cellId,
      delta: appliedDelta,
      goalTitle: goal.title || 'Reading goal',
      creditedAt: stamp,
    };
    writeCreditedMap(map);

    window.LifeOS.mandala?.recalculateMandalaRollups?.();
    const viewMandala = document.getElementById('view-mandala');
    if (viewMandala && viewMandala.classList.contains('active')) {
      window.LifeOS.mandala?.renderMandalaView?.();
    }

    return {
      bookId,
      changed: true,
      direction: 'inc',
      goal,
      current: nextCur,
      target,
      pct: nextPct,
      delta: appliedDelta,
    };
  }

  function revertMandalaCreditForBook(bookId) {
    if (!bookId) return { changed: false };
    const map = readCreditedMap();
    const entry = map[bookId];
    if (!entry) return { changed: false };

    const state = window.LifeOS.getState();
    const goal = (state.Mandala || []).find((c) => c.cellId === entry.cellId);
    let nextCur = 0;
    let target = 52;
    let nextPct = 0;

    if (goal) {
      target = (goal.targetValue !== '' && Number(goal.targetValue) > 0) ? Number(goal.targetValue) : 52;
      const prevCur = Math.max(0, Number(goal.currentValue) || 0);
      nextCur = Math.max(0, prevCur - (Number(entry.delta) || 0));
      nextPct = Math.min(100, Math.max(0, Math.round((nextCur / target) * 100)));
      const stamp = new Date().toISOString();
      store.upsertRecord('Mandala', {
        cellId: goal.cellId,
        currentValue: nextCur,
        progressPct: nextPct,
        updatedAt: stamp,
      });
      if (typeof store.markDirty === 'function') {
        store.markDirty('Mandala', goal.cellId);
      }
    }

    delete map[bookId];
    writeCreditedMap(map);

    window.LifeOS.mandala?.recalculateMandalaRollups?.();
    const viewMandala = document.getElementById('view-mandala');
    if (viewMandala && viewMandala.classList.contains('active')) {
      window.LifeOS.mandala?.renderMandalaView?.();
    }

    return { changed: true, direction: 'dec', goal, current: nextCur, target, pct: nextPct };
  }

  function handleBookProgressTransition(bookId, nextBook, options = {}) {
    const explicitSubGoal = options.subGoalCellId || '';
    if (isBookFinished(nextBook)) {
      return creditMandalaForFinishedBook(bookId, nextBook, explicitSubGoal);
    }
    const map = readCreditedMap();
    if (map[bookId]) {
      return revertMandalaCreditForBook(bookId);
    }
    return { changed: false, direction: 'none' };
  }

  function getGoalProgressToast(result, baseLabel) {
    if (!result || !result.changed || !result.goal) return null;
    const p = getPillarByIndex(result.goal.pillarIndex);
    const pName = p && p.title ? p.title : 'Mandala';
    const gName = result.goal.title && result.goal.title.trim() ? result.goal.title.trim() : 'reading goal';
    if (result.direction === 'inc') {
      return {
        message: `${baseLabel} · ${pName} "${gName}" +${result.delta} (${result.current}/${result.target})`,
        action: {
          label: 'Undo',
          onClick: () => {
            revertMandalaCreditForBook(result.bookId);
            ui.toast(`Reverted ${pName} "${gName}"`, 'default', 2600);
          },
        },
      };
    }
    if (result.direction === 'dec') {
      return {
        message: `${baseLabel} · ${pName} "${gName}" −1 (${result.current}/${result.target})`,
        action: null,
      };
    }
    return null;
  }

  function getPillars() {
    return window.LifeOS.getState().Mandala
      .filter((c) => c.type === 'pillar')
      .sort((a, b) => Number(a.pillarIndex) - Number(b.pillarIndex));
  }

  function getPillarByIndex(idx) {
    if (idx === '' || idx === null || idx === undefined) return null;
    return getPillars().find((p) => Number(p.pillarIndex) === Number(idx)) || null;
  }

  function setPillarFilter(idx) {
    pillarFilter = (idx === '' || idx === null || idx === undefined || idx === 'all') ? 'all' : String(idx);
    renderBooksView();
  }

  function safeImg(url) {
    if (window.LifeOS.media && window.LifeOS.media.safeImageUrl) {
      return window.LifeOS.media.safeImageUrl(url);
    }
    const s = String(url || '').trim();
    return (/^https?:\/\//i.test(s) || /^data:image\/(jpeg|png|webp|gif);base64,/i.test(s)) ? s : '';
  }

  function padWeek(n) {
    const num = Math.min(52, Math.max(1, Number(n) || 1));
    return `W${String(num).padStart(2, '0')}`;
  }

  function bookInitials(title) {
    const parts = String(title || 'BK').trim().split(/\s+/).filter(Boolean);
    return parts.slice(0, 2).map((w) => w[0] || '').join('').toUpperCase() || 'BK';
  }

  function renderStarsText(rating) {
    const r = Math.min(5, Math.max(0, Math.round(Number(rating) || 0)));
    if (r === 0) return '';
    const filled = (ui.icons && ui.icons.starFilled) || '';
    const outline = (ui.icons && ui.icons.starOutline) || '';
    return filled.repeat(r) + outline.repeat(5 - r);
  }

  function getFirstOpenWeek(books) {
    const used = new Set(books.map((b) => Number(b.weekNum)).filter((n) => n >= 1 && n <= 52));
    for (let w = 1; w <= 52; w++) {
      if (!used.has(w)) return w;
    }
    return 1;
  }

  function computeBookStats(allBooks) {
    const finished = allBooks.filter((b) => b.status === 'finished');
    const reading = allBooks.filter((b) => b.status === 'reading');
    const toRead = allBooks.filter((b) => b.status === 'to_read');

    const pagesRead = allBooks.reduce((sum, b) => {
      const cur = Math.max(0, Number(b.currentPage) || 0);
      const tot = Math.max(0, Number(b.totalPages) || 0);
      if (b.status === 'finished') return sum + (tot || cur);
      if (b.status === 'reading') return sum + cur;
      return sum;
    }, 0);

    const rated = allBooks.filter((b) => Number(b.rating) >= 1 && Number(b.rating) <= 5);
    const avgRating = rated.length > 0
      ? rated.reduce((sum, b) => sum + Number(b.rating), 0) / rated.length
      : null;

    const pace = getReadingPace
      ? getReadingPace(finished.length)
      : { expectedWeek: 0, delta: 0, label: 'On Track', status: 'neutral' };

    return {
      total: allBooks.length,
      finishedCount: finished.length,
      readingCount: reading.length,
      toReadCount: toRead.length,
      pagesRead,
      avgRating,
      ratedCount: rated.length,
      pace,
    };
  }

  function filterBooks(allBooks) {
    return allBooks.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (pillarFilter !== 'all' && String(b.pillarIndex) !== String(pillarFilter)) return false;
      return true;
    }).sort((a, b) => {
      const wa = Number(a.weekNum) || 99;
      const wb = Number(b.weekNum) || 99;
      if (wa !== wb) return wa - wb;
      return String(a.title || '').localeCompare(String(b.title || ''));
    });
  }

  // --------------------------------------------------------------------------
  // RENDER: 52-BOOK CHALLENGE VIEW
  // --------------------------------------------------------------------------
  function renderBooksView() {
    const container = document.getElementById('view-books');
    if (!container) return;

    const allBooks = store.getActive('Books');
    const stats = computeBookStats(allBooks);
    const filtered = filterBooks(allBooks);
    const pillars = getPillars();
    const progressPct = Math.min(100, Math.round((stats.finishedCount / 52) * 100));

    container.innerHTML = `
      <div class="view-header bk-view-header">
        <div class="bk-header-title-wrap">
          <h1>52 Books</h1>
          <span class="bk-header-sub tabular">${stats.finishedCount}/52 finished</span>
        </div>
        <div class="view-header-actions bk-header-actions">
          <div class="segmented" role="tablist" aria-label="Books view mode">
            <button type="button" class="seg-btn${viewMode === 'grid' ? ' active' : ''}" data-bk-view="grid">52 Weeks</button>
            <button type="button" class="seg-btn${viewMode === 'shelf' ? ' active' : ''}" data-bk-view="shelf">Bookshelf</button>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="bkAddBtn">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 5v14M5 12h14"/></svg>
            Add
          </button>
        </div>
      </div>

      <!-- Slim Single-Row KPI Strip (Monospace) -->
      <div class="bk-kpi-strip" aria-label="Reading progress summary">
        <div class="bk-kpi-item">
          <span class="bk-kpi-label">Finished</span>
          <span class="bk-kpi-val tabular">${stats.finishedCount}<span class="bk-kpi-dim">/52</span></span>
          <div class="progress-track bk-kpi-track" aria-hidden="true">
            <div class="progress-fill" style="width:${progressPct}%"></div>
          </div>
        </div>
        <div class="bk-kpi-item">
          <span class="bk-kpi-label">Pages</span>
          <span class="bk-kpi-val tabular">${stats.pagesRead.toLocaleString()}</span>
        </div>
        <div class="bk-kpi-item">
          <span class="bk-kpi-label">Avg Rating</span>
          <span class="bk-kpi-val tabular">${stats.avgRating !== null ? stats.avgRating.toFixed(1) : '—'}</span>
        </div>
        <div class="bk-kpi-item">
          <span class="bk-kpi-label">Pace</span>
          <span class="bk-kpi-val tabular pace-text-${escapeHtml(stats.pace.status)}">${escapeHtml(stats.pace.label)}</span>
        </div>
      </div>

      <!-- Single Tight Filter Toolbar -->
      <div class="bk-toolbar-compact">
        <div class="segmented bk-status-seg" role="tablist" aria-label="Book status filter">
          <button type="button" class="seg-btn${statusFilter === 'all' ? ' active' : ''}" data-bk-status="all">All <span class="tabular bk-seg-count">${stats.total}</span></button>
          <button type="button" class="seg-btn${statusFilter === 'reading' ? ' active' : ''}" data-bk-status="reading">Reading <span class="tabular bk-seg-count">${stats.readingCount}</span></button>
          <button type="button" class="seg-btn${statusFilter === 'to_read' ? ' active' : ''}" data-bk-status="to_read">To Read <span class="tabular bk-seg-count">${stats.toReadCount}</span></button>
          <button type="button" class="seg-btn${statusFilter === 'finished' ? ' active' : ''}" data-bk-status="finished">Finished <span class="tabular bk-seg-count">${stats.finishedCount}</span></button>
        </div>
        <div class="bk-toolbar-right">
          ${pillarFilter !== 'all' ? (() => {
            const activeP = getPillarByIndex(pillarFilter);
            const pVar = pillarCssVar(pillarFilter);
            return activeP ? `
              <button type="button" class="bk-active-pillar-chip rtl-safe bidi-auto" id="bkClearPillarChip" dir="auto" style="${pVar ? `--bk-pillar-var:${pVar};` : ''}" title="Clear pillar filter" aria-label="Clear pillar filter: ${escapeHtml(activeP.title)}">
                <span class="chip-dot" style="background:${pVar || escapeHtml(safeColor(activeP.color, '#0f766e'))};"></span>
                <span>${escapeHtml(activeP.title)}</span>
                <span aria-hidden="true">×</span>
              </button>
            ` : '';
          })() : ''}
          <select id="bkPillarFilter" class="select select-compact bk-pillar-select" aria-label="Filter by pillar">
            <option value="all"${pillarFilter === 'all' ? ' selected' : ''}>All pillars</option>
            ${pillars.map((p) => `<option value="${p.pillarIndex}"${String(pillarFilter) === String(p.pillarIndex) ? ' selected' : ''}>${escapeHtml(p.title)}</option>`).join('')}
          </select>
        </div>
      </div>

      ${viewMode === 'grid'
        ? renderWeekGridHtml(filtered, allBooks, stats.pace.expectedWeek)
        : renderBookshelfHtml(filtered)}
    `;

    bindBooksEvents(container, allBooks);
  }

  function renderWeekGridHtml(filteredBooks, allBooks, currentWeek) {
    const byWeek = new Map();
    filteredBooks.forEach((b) => {
      const wn = Number(b.weekNum);
      if (wn >= 1 && wn <= 52) {
        if (!byWeek.has(wn)) byWeek.set(wn, []);
        byWeek.get(wn).push(b);
      }
    });

    const isFiltered = statusFilter !== 'all' || pillarFilter !== 'all';
    const allByWeek = new Map();
    allBooks.forEach((b) => {
      const wn = Number(b.weekNum);
      if (wn >= 1 && wn <= 52) {
        if (!allByWeek.has(wn)) allByWeek.set(wn, []);
        allByWeek.get(wn).push(b);
      }
    });

    let cells = '';
    for (let w = 1; w <= 52; w++) {
      const list = byWeek.get(w) || [];
      const primary = list[0] || null;
      const isDimmed = isFiltered && !primary && allByWeek.has(w);
      const isCurrent = currentWeek === w;

      if (!primary) {
        cells += `
          <button type="button" class="bk-week-cell bk-week-cell-compact empty${isCurrent ? ' current' : ''}${isDimmed ? ' dimmed' : ''}" data-bk-open-week="${w}" title="Add book for ${padWeek(w)}">
            <span class="bk-week-num tabular">${padWeek(w)}</span>
            <span class="bk-week-plus" aria-hidden="true">+</span>
          </button>
        `;
      } else {
        const meta = STATUS_META[primary.status] || STATUS_META.to_read;
        const p = getPillarByIndex(primary.pillarIndex);
        const pColor = p ? safeColor(p.color, '#059669') : '';
        const extra = list.length - 1;
        cells += `
          <button type="button" class="bk-week-cell bk-week-cell-compact ${meta.cls}${isCurrent ? ' current' : ''}" data-bk-edit="${escapeHtml(primary.id)}" title="${padWeek(w)} — ${escapeHtml(primary.title)}${primary.author ? ' by ' + escapeHtml(primary.author) : ''}">
            <div class="bk-week-top">
              <span class="bk-week-num tabular">${padWeek(w)}</span>
              ${extra > 0 ? `<span class="bk-week-extra tabular">+${extra}</span>` : (pColor ? `<span class="chip-dot" style="background:${meta.cls === 'finished' ? 'var(--on-accent)' : escapeHtml(pColor)};"></span>` : '')}
            </div>
            <span class="bk-week-title rtl-safe bidi-auto" dir="auto">${escapeHtml(primary.title || 'Untitled')}</span>
            ${primary.status === 'reading' && Number(primary.totalPages) > 0
              ? `<span class="bk-week-meta tabular">${Math.min(100, Math.round(((Number(primary.currentPage) || 0) / Number(primary.totalPages)) * 100))}%</span>`
              : (primary.status === 'finished' && Number(primary.rating) > 0
                ? `<span class="bk-week-meta tabular" aria-label="Rated ${Number(primary.rating)} out of 5">${Number(primary.rating)}/5</span>`
                : '')}
          </button>
        `;
      }
    }

    const unslotted = filteredBooks.filter((b) => {
      const wn = Number(b.weekNum);
      return !(wn >= 1 && wn <= 52);
    });

    return `
      <div class="card bk-grid-card">
        <div class="bk-grid-legend">
          <span class="cal-legend-item"><span class="bk-swatch finished"></span>Finished</span>
          <span class="cal-legend-item"><span class="bk-swatch reading"></span>Reading</span>
          <span class="cal-legend-item"><span class="bk-swatch to-read"></span>To Read</span>
          <span class="cal-legend-item"><span class="bk-swatch empty"></span>Open</span>
          ${currentWeek > 0 ? `<span class="cal-legend-item bk-legend-week"><span class="tabular">Now: ${padWeek(currentWeek)}</span></span>` : ''}
        </div>
        <div class="bk-week-grid bk-week-grid-compact">${cells}</div>
      </div>

      ${unslotted.length > 0 ? `
        <div class="bk-unslotted-wrap">
          <div class="task-group-title">Unassigned Week (${unslotted.length})</div>
          ${renderBookshelfHtml(unslotted)}
        </div>
      ` : ''}
    `;
  }

  function renderBookshelfHtml(books) {
    if (books.length === 0) {
      return `
        <div class="card empty-state" style="padding:36px 20px;">
          <div class="empty-state-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
          </div>
          <h3>No books match this filter</h3>
          <p>Add a book to kick off your 2027 52-week reading challenge.</p>
          <button type="button" class="btn btn-primary btn-sm" id="bkEmptyAddBtn">Add First Book</button>
        </div>
      `;
    }

    return `
      <div class="bk-shelf-grid bk-shelf-dense bk-shelf-cover-only">
        ${books.map((b) => {
          const meta = STATUS_META[b.status] || STATUS_META.to_read;
          const p = getPillarByIndex(b.pillarIndex);
          const pVar = pillarCssVar(b.pillarIndex);
          const color = pVar || (p ? safeColor(p.color, '#059669') : 'var(--accent)');
          const cover = safeImg(b.coverUrl);
          const cur = Math.max(0, Number(b.currentPage) || 0);
          const tot = Math.max(0, Number(b.totalPages) || 0);
          const pct = b.status === 'finished' ? 100 : (tot > 0 ? Math.min(100, Math.round((cur / tot) * 100)) : 0);
          const weekLabel = Number(b.weekNum) >= 1 && Number(b.weekNum) <= 52 ? padWeek(b.weekNum) : '—';
          const titleText = b.title || 'Untitled Book';
          const isReading = b.status === 'reading';
          const statusNote = isReading ? 'Currently reading' : meta.label;
          const pillarNote = p ? ` • ${p.title}` : '';
          const ariaLabel = `${weekLabel} — ${titleText} (${statusNote}${pct > 0 ? `, ${pct}%` : ''}${pillarNote})`;
          const tileStyle = `--bk-color:${escapeHtml(color)};${pVar ? `--bk-pillar-var:${pVar};` : ''}`;

          return `
            <button type="button" class="bk-cover-tile ${meta.cls}"${p ? ' data-pillar-linked="true"' : ''} style="${tileStyle}" data-bk-edit="${escapeHtml(b.id)}" aria-label="${escapeHtml(ariaLabel)}" title="${escapeHtml(ariaLabel)}">
              ${cover
                ? `<img src="${escapeHtml(cover)}" alt="" loading="lazy" data-bk-img-fallback data-bk-title="${escapeHtml(titleText)}" />`
                : `<span class="bk-cover-tile-monogram tabular rtl-safe bidi-auto" dir="auto">${escapeHtml(bookInitials(b.title))}</span>`}
              <span class="bk-cover-tile-week tabular" aria-hidden="true">${weekLabel}</span>
              ${isReading ? `<span class="bk-cover-tile-reading-dot" aria-hidden="true"></span>` : ''}
              <span class="bk-cover-tile-pct tabular" aria-hidden="true">${pct}%</span>
              <span class="bk-cover-tile-progress" aria-hidden="true">
                <span class="bk-cover-tile-progress-fill ${meta.cls}" style="width:${pct}%"></span>
              </span>
            </button>
          `;
        }).join('')}
      </div>
    `;
  }

  function bindBooksEvents(container, allBooks) {
    container.querySelectorAll('[data-bk-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        viewMode = btn.dataset.bkView;
        renderBooksView();
      });
    });

    container.querySelectorAll('[data-bk-status]').forEach((btn) => {
      btn.addEventListener('click', () => {
        statusFilter = btn.dataset.bkStatus;
        renderBooksView();
      });
    });

    container.querySelector('#bkPillarFilter')?.addEventListener('change', (e) => {
      pillarFilter = e.target.value;
      renderBooksView();
    });

    container.querySelector('#bkClearPillarChip')?.addEventListener('click', () => {
      pillarFilter = 'all';
      renderBooksView();
    });

    container.querySelector('#bkAddBtn')?.addEventListener('click', () => {
      openBookModal(null, {
        weekNum: getFirstOpenWeek(allBooks),
        status: statusFilter === 'all' ? 'to_read' : statusFilter,
        pillarIndex: pillarFilter !== 'all' ? Number(pillarFilter) : '',
      });
    });

    container.querySelector('#bkEmptyAddBtn')?.addEventListener('click', () => {
      openBookModal(null, {
        weekNum: getFirstOpenWeek(allBooks),
        status: statusFilter === 'all' ? 'reading' : statusFilter,
        pillarIndex: pillarFilter !== 'all' ? Number(pillarFilter) : '',
      });
    });

    container.querySelectorAll('[data-bk-open-week]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openBookModal(null, {
          weekNum: Number(btn.dataset.bkOpenWeek),
          status: statusFilter === 'all' ? 'to_read' : statusFilter,
          pillarIndex: pillarFilter !== 'all' ? Number(pillarFilter) : '',
        });
      });
    });

    container.querySelectorAll('[data-bk-edit]').forEach((el) => {
      el.addEventListener('click', () => openBookModal(el.dataset.bkEdit));
    });

    container.querySelectorAll('[data-bk-page]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.dataset.bkPage;
        const delta = Number(btn.dataset.delta) || 0;
        const b = window.LifeOS.getState().Books.find((x) => x.id === id);
        if (!b) return;
        const tot = Number(b.totalPages) || 0;
        const cur = Number(b.currentPage) || 0;
        const next = Math.max(0, tot > 0 ? Math.min(tot, cur + delta) : cur + delta);
        const nextBook = { ...b, currentPage: next };
        store.upsertRecord('Books', { id: b.id, currentPage: next });
        const creditRes = handleBookProgressTransition(b.id, nextBook);
        if (delta > 0 && tot > 0 && next >= tot) {
          const extraNote = creditRes && creditRes.changed && creditRes.direction === 'inc'
            ? ` • ${creditRes.goal?.title || 'Reading goal'} +${creditRes.delta} (${creditRes.current}/${creditRes.target})`
            : '';
          ui.toast(`Reached page ${tot} of "${b.title}"!${extraNote}`, 'success', 5500, {
            label: 'Mark Finished',
            onClick: () => {
              const finBook = { ...nextBook, status: 'finished', currentPage: tot, finishedDate: toDateStr() };
              store.upsertRecord('Books', { id: b.id, status: 'finished', currentPage: tot, finishedDate: finBook.finishedDate });
              handleBookProgressTransition(b.id, finBook);
            },
          });
        }
      });
    });

    container.querySelectorAll('[data-bk-toggle-notes]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.bkToggleNotes;
        if (expandedTakeaways.has(id)) expandedTakeaways.delete(id);
        else expandedTakeaways.add(id);
        renderBooksView();
      });
    });

    container.querySelectorAll('[data-bk-img-fallback]').forEach((img) => {
      img.addEventListener('error', () => {
        const parent = img.parentElement;
        const fallbackTitle = img.dataset.bkTitle || img.alt || '';
        img.remove();
        if (parent) {
          const span = document.createElement('span');
          span.className = parent.classList.contains('bk-cover-tile')
            ? 'bk-cover-tile-monogram tabular rtl-safe bidi-auto'
            : 'bk-monogram tabular';
          span.setAttribute('dir', 'auto');
          span.textContent = bookInitials(fallbackTitle);
          const weekEl = parent.querySelector('.bk-cover-tile-week');
          if (weekEl) parent.insertBefore(span, weekEl);
          else parent.appendChild(span);
        }
      }, { once: true });
    });
  }

  // --------------------------------------------------------------------------
  // ADD / EDIT BOOK MODAL
  // --------------------------------------------------------------------------
  let modalCoverMode = 'upload'; // 'upload' | 'url'
  let modalCoverUrl = '';
  let modalRating = 0;

  function ensureBookModal() {
    let modal = document.getElementById('bookModal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'bookModal';
    modal.className = 'modal-backdrop hidden';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.innerHTML = `
      <div class="modal">
        <div class="modal-header">
          <h2 id="bookModalTitle">Add Book</h2>
          <button type="button" class="icon-btn sm" id="closeBookModalBtn" aria-label="Close book modal">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </div>
        <form id="bookForm" class="modal-body" autocomplete="off">
          <input type="hidden" id="bkId" />

          <div class="field-row">
            <div class="field">
              <label for="bkWeekNum">Week # (1–52)</label>
              <input id="bkWeekNum" type="number" min="1" max="52" class="input tabular" placeholder="1" />
            </div>
            <div class="field">
              <label for="bkStatus">Status</label>
              <select id="bkStatus" class="select">
                <option value="to_read">To Read</option>
                <option value="reading">Reading</option>
                <option value="finished">Finished</option>
              </select>
            </div>
          </div>

          <div class="field">
            <label for="bkTitle">Book Title</label>
            <input id="bkTitle" type="text" class="input" placeholder="e.g. Deep Work" required maxlength="180" />
          </div>

          <div class="field">
            <label for="bkAuthor">Author</label>
            <input id="bkAuthor" type="text" class="input" placeholder="e.g. Cal Newport" maxlength="120" />
          </div>

          <div class="field-row-3">
            <div class="field">
              <label for="bkCurrentPage">Current Page</label>
              <input id="bkCurrentPage" type="number" min="0" class="input tabular" placeholder="0" />
            </div>
            <div class="field">
              <label for="bkTotalPages">Total Pages</label>
              <input id="bkTotalPages" type="number" min="0" class="input tabular" placeholder="304" />
            </div>
            <div class="field">
              <label for="bkFinishedDate">Finished Date</label>
              <input id="bkFinishedDate" type="date" class="input" />
            </div>
          </div>

          <div class="field-row">
            <div class="field">
              <label for="bkPillar">Mandala Pillar</label>
              <select id="bkPillar" class="select"></select>
            </div>
            <div class="field">
              <label for="bkSubGoal">Linked Sub-Goal (Optional)</label>
              <select id="bkSubGoal" class="select"></select>
            </div>
          </div>
          <span id="bkMindsetGoalHint" class="field-hint bk-goal-hint tabular"></span>

          <div class="field">
            <label>Rating (1–5)</label>
            <div id="bkRatingPicker" class="bk-rating-picker">
              ${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="bk-star-btn" data-bk-rate="${n}" aria-label="${n} star${n === 1 ? '' : 's'}">${(ui.icons && ui.icons.starFilled) || ''}</button>`).join('')}
            </div>
          </div>

          <div class="field">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;">
              <label style="margin:0;">Book Cover (Optional)</label>
              <div class="segmented" style="padding:2px;">
                <button type="button" class="seg-btn active" data-bk-src="upload" style="min-height:30px;padding:0 10px;font-size:11.5px;">Upload</button>
                <button type="button" class="seg-btn" data-bk-src="url" style="min-height:30px;padding:0 10px;font-size:11.5px;">External URL</button>
              </div>
            </div>

            <div id="bkUploadPane">
              <label class="upload-dropzone" for="bkCoverFile" style="min-height:64px;">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>
                <span id="bkUploadLabel">Upload cover (compressed to 1200px JPEG → Drive)</span>
                <input id="bkCoverFile" type="file" accept="image/*" class="sr-only" />
              </label>
            </div>

            <div id="bkUrlPane" class="hidden">
              <input id="bkCoverUrl" type="url" class="input" placeholder="https://..." />
            </div>

            <div id="bkPreviewBox" class="vb-modal-preview hidden" style="flex-direction:row;align-items:center;gap:12px;">
              <img id="bkPreviewImg" src="" alt="Cover preview" style="width:60px;height:86px;object-fit:cover;max-height:86px;" />
              <button type="button" class="btn btn-ghost btn-sm" id="bkClearCoverBtn">Clear cover</button>
            </div>
            <span id="bkUploadStatus" class="field-hint"></span>
          </div>

          <div class="field">
            <label for="bkTakeaways">Key Takeaways / Notes</label>
            <textarea id="bkTakeaways" class="textarea" rows="3" placeholder="Best insights, quotes, or action items from this book…"></textarea>
          </div>
        </form>
        <div class="modal-footer bk-modal-footer">
          <div class="bk-modal-footer-left">
            <button type="button" id="deleteBookBtn" class="btn btn-danger hidden">Delete</button>
            <button type="button" id="viewBookInMandalaBtn" class="btn btn-secondary btn-sm hidden">View in Mandala →</button>
          </div>
          <div class="modal-footer-right">
            <button type="button" class="btn btn-ghost" id="cancelBookModalBtn">Cancel</button>
            <button type="submit" form="bookForm" class="btn btn-primary" id="saveBookBtn">Save Book</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const close = () => modal.classList.add('hidden');
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
    modal.querySelector('#closeBookModalBtn').addEventListener('click', close);
    modal.querySelector('#cancelBookModalBtn').addEventListener('click', close);

    const syncViewInMandalaBtn = () => {
      const btn = modal.querySelector('#viewBookInMandalaBtn');
      const hint = modal.querySelector('#bkMindsetGoalHint');
      const id = modal.querySelector('#bkId').value;
      const pVal = modal.querySelector('#bkPillar').value;
      const sgVal = modal.querySelector('#bkSubGoal').value;
      const hasTarget = Boolean(sgVal || pVal !== '');
      btn.classList.toggle('hidden', !hasTarget);
      if (hint) {
        const creditedMap = readCreditedMap();
        const credited = id && creditedMap[id];
        const previewGoal = resolveReadingGoal(
          { id, pillarIndex: pVal === '' ? '' : Number(pVal) },
          sgVal
        );
        if (credited) {
          hint.textContent = `Already credited to ${credited.goalTitle || 'reading goal'} (no double-count)`;
        } else if (previewGoal) {
          const tgt = (previewGoal.targetValue !== '' && Number(previewGoal.targetValue) > 0) ? Number(previewGoal.targetValue) : 52;
          const cur = Math.max(0, Number(previewGoal.currentValue) || 0);
          hint.textContent = `Finishing credits +1 → ${formatMandalaGoalLabel(previewGoal)} (${cur}/${tgt})`;
        } else {
          hint.textContent = '';
        }
      }
    };

    const populateSubGoalSelect = (pillarVal, selectedCellId = '') => {
      const sgSel = modal.querySelector('#bkSubGoal');
      if (pillarVal === '' || pillarVal === null || pillarVal === undefined) {
        sgSel.innerHTML = `<option value="">Select a pillar first…</option>`;
        sgSel.disabled = true;
        sgSel.value = '';
        syncViewInMandalaBtn();
        return;
      }
      const goals = getSubGoalsForPillar(pillarVal);
      sgSel.disabled = false;
      sgSel.innerHTML = `<option value="">Whole pillar (no sub-goal)</option>` + goals
        .map((g) => {
          const gLabel = g.title && g.title.trim() ? g.title.trim() : `Goal ${(Number(g.goalIndex) || 0) + 1}`;
          return `<option value="${escapeHtml(g.cellId)}">${Number(g.goalIndex) + 1}. ${escapeHtml(gLabel)}</option>`;
        })
        .join('');
      const hasSelected = selectedCellId && goals.some((g) => g.cellId === selectedCellId);
      sgSel.value = hasSelected ? selectedCellId : '';
      syncViewInMandalaBtn();
    };

    modal.querySelector('#bkPillar').addEventListener('change', (e) => {
      populateSubGoalSelect(e.target.value, '');
    });
    modal.querySelector('#bkSubGoal').addEventListener('change', syncViewInMandalaBtn);

    modal.querySelector('#viewBookInMandalaBtn').addEventListener('click', () => {
      const pVal = modal.querySelector('#bkPillar').value;
      const sgVal = modal.querySelector('#bkSubGoal').value;
      let targetCellId = sgVal;
      if (!targetCellId && pVal !== '') {
        const pCell = getPillarByIndex(pVal);
        targetCellId = pCell ? pCell.cellId : '';
      }
      if (!targetCellId) return;
      close();
      if (ui.openMandalaCell) {
        ui.openMandalaCell(targetCellId);
      } else {
        ui.navigateTo('mandala');
        window.LifeOS.mandala?.focusAndOpenCell?.(targetCellId);
      }
    });

    const updatePreview = (url) => {
      const box = modal.querySelector('#bkPreviewBox');
      const img = modal.querySelector('#bkPreviewImg');
      const valid = safeImg(url);
      if (valid) {
        img.src = valid;
        box.classList.remove('hidden');
      } else {
        img.removeAttribute('src');
        box.classList.add('hidden');
      }
    };

    const setSrcMode = (next) => {
      modalCoverMode = next;
      modal.querySelectorAll('[data-bk-src]').forEach((b) => b.classList.toggle('active', b.dataset.bkSrc === next));
      modal.querySelector('#bkUploadPane').classList.toggle('hidden', next !== 'upload');
      modal.querySelector('#bkUrlPane').classList.toggle('hidden', next !== 'url');
    };

    const renderRatingButtons = () => {
      modal.querySelectorAll('[data-bk-rate]').forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.bkRate) <= modalRating);
      });
    };

    modal.querySelectorAll('[data-bk-src]').forEach((btn) => {
      btn.addEventListener('click', () => setSrcMode(btn.dataset.bkSrc));
    });

    modal.querySelectorAll('[data-bk-rate]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = Number(btn.dataset.bkRate);
        modalRating = modalRating === val ? 0 : val;
        renderRatingButtons();
      });
    });

    modal.querySelector('#bkStatus').addEventListener('change', (e) => {
      const fin = modal.querySelector('#bkFinishedDate');
      const cur = modal.querySelector('#bkCurrentPage');
      const tot = modal.querySelector('#bkTotalPages');
      if (e.target.value === 'finished') {
        if (!fin.value) fin.value = toDateStr();
        if (tot.value && Number(tot.value) > 0) cur.value = tot.value;
      }
    });

    modal.querySelector('#bkCoverUrl').addEventListener('input', (e) => updatePreview(e.target.value.trim()));

    modal.querySelector('#bkClearCoverBtn').addEventListener('click', () => {
      modalCoverUrl = '';
      modal.querySelector('#bkCoverUrl').value = '';
      modal.querySelector('#bkCoverFile').value = '';
      modal.querySelector('#bkUploadStatus').textContent = '';
      updatePreview('');
    });

    modal.querySelector('#bkCoverFile').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const statusEl = modal.querySelector('#bkUploadStatus');
      const saveBtn = modal.querySelector('#saveBookBtn');
      const lbl = modal.querySelector('#bkUploadLabel');
      saveBtn.disabled = true;
      lbl.textContent = 'Compressing & uploading…';
      statusEl.textContent = '';

      try {
        const res = await window.LifeOS.media.compressAndUploadImage(file, 'book');
        modalCoverUrl = res.url;
        updatePreview(res.url);
        statusEl.textContent = res.isLocalFallback
          ? `Compressed ${res.originalKb} KB → ${res.sizeKb} KB (saved locally offline)`
          : `Uploaded to Drive (${res.sizeKb} KB)`;
        lbl.textContent = 'Replace cover';
      } catch (err) {
        statusEl.textContent = err.message;
        ui.toast(`Cover upload failed: ${err.message}`, 'error');
        lbl.textContent = 'Upload cover (compressed to 1200px JPEG → Drive)';
      } finally {
        saveBtn.disabled = false;
      }
    });

    modal.querySelector('#bookForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = modal.querySelector('#bkId').value || uid('book');
      const title = modal.querySelector('#bkTitle').value.trim();
      if (!title) return;

      const existing = window.LifeOS.getState().Books.find((x) => x.id === id);
      const status = modal.querySelector('#bkStatus').value;
      const weekRaw = modal.querySelector('#bkWeekNum').value;
      const weekNum = weekRaw === '' ? '' : Math.min(52, Math.max(1, Number(weekRaw)));
      const totalPages = modal.querySelector('#bkTotalPages').value === '' ? '' : Math.max(0, Number(modal.querySelector('#bkTotalPages').value));
      let currentPage = modal.querySelector('#bkCurrentPage').value === '' ? 0 : Math.max(0, Number(modal.querySelector('#bkCurrentPage').value));
      if (status === 'finished' && totalPages !== '' && Number(totalPages) > 0) {
        currentPage = Number(totalPages);
      }
      const pillarRaw = modal.querySelector('#bkPillar').value;
      const pillarIndex = pillarRaw === '' ? '' : Number(pillarRaw);
      const subGoalVal = pillarIndex === '' ? '' : (modal.querySelector('#bkSubGoal').value || '');
      let finishedDate = modal.querySelector('#bkFinishedDate').value;
      if (status === 'finished' && !finishedDate) finishedDate = toDateStr();

      const coverUrl = modalCoverMode === 'url'
        ? safeImg(modal.querySelector('#bkCoverUrl').value.trim())
        : safeImg(modalCoverUrl);

      setBookSubGoal(id, subGoalVal);

      const savedBookRecord = {
        id,
        weekNum,
        title,
        author: modal.querySelector('#bkAuthor').value.trim(),
        status,
        currentPage,
        totalPages,
        pillarIndex,
        rating: modalRating > 0 ? modalRating : '',
        coverUrl,
        takeaways: modal.querySelector('#bkTakeaways').value.trim(),
        finishedDate,
        deleted: false,
      };
      store.upsertRecord('Books', savedBookRecord);

      const transition = handleBookProgressTransition(id, savedBookRecord, { subGoalCellId: subGoalVal });
      const baseLabel = existing ? 'Book updated' : 'Book added';
      const goalToast = getGoalProgressToast(transition, baseLabel);

      close();
      if (goalToast) {
        ui.toast(goalToast.message, 'success', 5500, goalToast.action);
      } else {
        ui.toast(baseLabel, 'success');
      }
    });

    modal.querySelector('#deleteBookBtn').addEventListener('click', () => {
      const id = modal.querySelector('#bkId').value;
      if (!id) return;
      store.softDeleteWithUndo('Books', id, 'Book removed');
      close();
    });

    modal._setSrcMode = setSrcMode;
    modal._updatePreview = updatePreview;
    modal._renderRating = renderRatingButtons;
    modal._populateSubGoals = populateSubGoalSelect;
    return modal;
  }

  function openBookModal(bookId = null, defaults = {}) {
    const modal = ensureBookModal();
    const existing = bookId
      ? window.LifeOS.getState().Books.find((x) => x.id === bookId)
      : null;

    const pillarSel = modal.querySelector('#bkPillar');
    pillarSel.innerHTML = `<option value="">None</option>` + getPillars()
      .map((p) => `<option value="${p.pillarIndex}">${escapeHtml(p.title)}</option>`)
      .join('');

    modal.querySelector('#bookModalTitle').textContent = existing ? 'Edit Book' : 'Add Book';
    modal.querySelector('#bkId').value = existing ? existing.id : '';
    const defaultWeek = defaults.weekNum || getFirstOpenWeek(store.getActive('Books'));
    modal.querySelector('#bkWeekNum').value = existing ? (existing.weekNum !== '' ? existing.weekNum : '') : defaultWeek;
    modal.querySelector('#bkStatus').value = existing ? (existing.status || 'to_read') : (defaults.status || 'to_read');
    modal.querySelector('#bkTitle').value = existing ? (existing.title || '') : (defaults.title || '');
    modal.querySelector('#bkAuthor').value = existing ? (existing.author || '') : '';
    modal.querySelector('#bkCurrentPage').value = existing ? (existing.currentPage !== '' ? existing.currentPage : 0) : 0;
    modal.querySelector('#bkTotalPages').value = existing ? (existing.totalPages !== '' ? existing.totalPages : '') : '';
    modal.querySelector('#bkFinishedDate').value = existing ? (existing.finishedDate || '') : (defaults.status === 'finished' ? toDateStr() : '');

    const initPillar = existing
      ? (existing.pillarIndex !== '' && existing.pillarIndex !== undefined && existing.pillarIndex !== null ? String(existing.pillarIndex) : '')
      : (defaults.pillarIndex !== '' && defaults.pillarIndex !== undefined && defaults.pillarIndex !== null ? String(defaults.pillarIndex) : '');
    pillarSel.value = initPillar;
    const initSubGoal = existing
      ? getBookSubGoal(existing.id)
      : (defaults.subGoalCellId || '');
    modal._populateSubGoals(initPillar, initSubGoal);

    modal.querySelector('#bkTakeaways').value = existing ? (existing.takeaways || '') : '';

    modalRating = existing && Number(existing.rating) > 0 ? Number(existing.rating) : 0;
    modal._renderRating();

    modal.querySelector('#bkCoverFile').value = '';
    modal.querySelector('#bkUploadStatus').textContent = '';
    const existingUrl = existing ? (existing.coverUrl || '') : '';
    modalCoverUrl = existingUrl;
    modal.querySelector('#bkUploadLabel').textContent = existingUrl ? 'Replace cover' : 'Upload cover (compressed to 1200px JPEG → Drive)';
    const isExternal = /^https?:\/\//i.test(existingUrl) && !existingUrl.includes('drive.google.com/thumbnail');
    modal.querySelector('#bkCoverUrl').value = isExternal ? existingUrl : '';
    modal._setSrcMode(isExternal ? 'url' : 'upload');
    modal._updatePreview(existingUrl);

    modal.querySelector('#deleteBookBtn').classList.toggle('hidden', !existing);
    modal.classList.remove('hidden');
    setTimeout(() => modal.querySelector('#bkTitle').focus(), 60);
  }

  ui.registerViewRenderer('books', renderBooksView);
  window.LifeOS.books = {
    openBookModal,
    renderBooksView,
    getBookSubGoal,
    setBookSubGoal,
    getBooksForMandalaCell,
    getPillarBookStats,
    setPillarFilter,
    isBookFinished,
    creditMandalaForFinishedBook,
    revertMandalaCreditForBook,
    handleBookProgressTransition,
  };
})();
