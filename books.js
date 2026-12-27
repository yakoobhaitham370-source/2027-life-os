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

  function getPillars() {
    return window.LifeOS.getState().Mandala
      .filter((c) => c.type === 'pillar')
      .sort((a, b) => Number(a.pillarIndex) - Number(b.pillarIndex));
  }

  function getPillarByIndex(idx) {
    if (idx === '' || idx === null || idx === undefined) return null;
    return getPillars().find((p) => Number(p.pillarIndex) === Number(idx)) || null;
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
      <div class="view-header">
        <div>
          <h1>52-Book Challenge</h1>
          <p class="view-header-sub">One book a week across 2027 • Track pages, ratings, covers &amp; key takeaways</p>
        </div>
        <div class="view-header-actions">
          <div class="segmented" role="tablist" aria-label="Books view mode">
            <button type="button" class="seg-btn${viewMode === 'grid' ? ' active' : ''}" data-bk-view="grid">52-Week Grid</button>
            <button type="button" class="seg-btn${viewMode === 'shelf' ? ' active' : ''}" data-bk-view="shelf">Bookshelf Cards</button>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="bkAddBtn">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 5v14M5 12h14"/></svg>
            Add Book
          </button>
        </div>
      </div>

      <!-- KPI Strip (Monospace) -->
      <div class="review-kpi-grid books-kpi-grid">
        <div class="review-kpi">
          <span class="review-kpi-label">Books Finished</span>
          <span class="review-kpi-value tabular">${stats.finishedCount} <span style="font-size:16px;color:var(--text-subtle);">/ 52</span></span>
          <div class="progress-track" style="height:5px;margin-top:6px;">
            <div class="progress-fill" style="width:${progressPct}%"></div>
          </div>
        </div>

        <div class="review-kpi">
          <span class="review-kpi-label">Pages Read</span>
          <span class="review-kpi-value tabular">${stats.pagesRead.toLocaleString()}</span>
          <span class="review-kpi-sub"><span class="tabular">${stats.readingCount}</span> reading · <span class="tabular">${stats.toReadCount}</span> queued</span>
        </div>

        <div class="review-kpi">
          <span class="review-kpi-label">Avg Rating</span>
          <span class="review-kpi-value tabular">${stats.avgRating !== null ? stats.avgRating.toFixed(1) : '—'}</span>
          <span class="review-kpi-sub">${stats.ratedCount > 0 ? `${stats.ratedCount} rated book${stats.ratedCount === 1 ? '' : 's'}` : 'No ratings yet'}</span>
        </div>

        <div class="review-kpi">
          <span class="review-kpi-label">2027 Pace</span>
          <span class="review-kpi-value tabular pace-text-${escapeHtml(stats.pace.status)}" style="font-size:clamp(18px,2vw,22px);">${escapeHtml(stats.pace.label)}</span>
          <span class="review-kpi-sub">${stats.pace.expectedWeek > 0 ? `Week ${stats.pace.expectedWeek} of 52` : 'Goal: 1 book / week'}</span>
        </div>
      </div>

      <!-- Filter Bar -->
      <div class="card" style="padding:16px 18px;margin-bottom:16px;">
        <div class="filter-bar" style="margin-bottom:0;">
          <div class="segmented" role="tablist" aria-label="Book status filter">
            <button type="button" class="seg-btn${statusFilter === 'all' ? ' active' : ''}" data-bk-status="all">All <span class="tabular" style="opacity:0.7;">(${stats.total})</span></button>
            <button type="button" class="seg-btn${statusFilter === 'reading' ? ' active' : ''}" data-bk-status="reading">Reading <span class="tabular" style="opacity:0.7;">(${stats.readingCount})</span></button>
            <button type="button" class="seg-btn${statusFilter === 'to_read' ? ' active' : ''}" data-bk-status="to_read">To Read <span class="tabular" style="opacity:0.7;">(${stats.toReadCount})</span></button>
            <button type="button" class="seg-btn${statusFilter === 'finished' ? ' active' : ''}" data-bk-status="finished">Finished <span class="tabular" style="opacity:0.7;">(${stats.finishedCount})</span></button>
          </div>
          <div class="task-toolbar-right">
            <select id="bkPillarFilter" class="select select-compact" style="min-height:38px;padding:0 12px;width:auto;">
              <option value="all"${pillarFilter === 'all' ? ' selected' : ''}>All pillars</option>
              ${pillars.map((p) => `<option value="${p.pillarIndex}"${String(pillarFilter) === String(p.pillarIndex) ? ' selected' : ''}>${escapeHtml(p.title)}</option>`).join('')}
            </select>
          </div>
        </div>
      </div>

      ${viewMode === 'grid'
        ? renderWeekGridHtml(filtered, allBooks, stats.pace.expectedWeek)
        : renderBookshelfHtml(filtered)}
    `;

    bindBooksEvents(container, allBooks);
  }

  function renderWeekGridHtml(filteredBooks, allBooks, currentWeek) {
    // Map weekNum -> books matching filter (and track total unfiltered for empty vs filtered feel)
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
          <button type="button" class="bk-week-cell empty${isCurrent ? ' current' : ''}${isDimmed ? ' dimmed' : ''}" data-bk-open-week="${w}" title="Add book for ${padWeek(w)}">
            <span class="bk-week-num tabular">${padWeek(w)}</span>
            <span class="bk-week-plus">+</span>
          </button>
        `;
      } else {
        const meta = STATUS_META[primary.status] || STATUS_META.to_read;
        const p = getPillarByIndex(primary.pillarIndex);
        const pColor = p ? safeColor(p.color, '#059669') : '';
        const extra = list.length - 1;
        cells += `
          <button type="button" class="bk-week-cell ${meta.cls}${isCurrent ? ' current' : ''}" data-bk-edit="${escapeHtml(primary.id)}" title="${padWeek(w)} — ${escapeHtml(primary.title)}${primary.author ? ' by ' + escapeHtml(primary.author) : ''}">
            <div class="bk-week-top">
              <span class="bk-week-num tabular">${padWeek(w)}</span>
              ${extra > 0 ? `<span class="bk-week-extra tabular">+${extra}</span>` : (pColor ? `<span class="chip-dot" style="background:${meta.cls === 'finished' ? 'var(--on-accent)' : escapeHtml(pColor)};"></span>` : '')}
            </div>
            <span class="bk-week-title rtl-safe" dir="auto">${escapeHtml(primary.title || 'Untitled')}</span>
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
      <div class="card">
        <div class="bk-grid-legend">
          <span class="cal-legend-item"><span class="bk-swatch finished"></span>Finished</span>
          <span class="cal-legend-item"><span class="bk-swatch reading"></span>Reading</span>
          <span class="cal-legend-item"><span class="bk-swatch to-read"></span>To Read</span>
          <span class="cal-legend-item"><span class="bk-swatch empty"></span>Open slot</span>
          ${currentWeek > 0 ? `<span class="cal-legend-item" style="margin-left:auto;"><span class="tabular">Current: ${padWeek(currentWeek)}</span></span>` : ''}
        </div>
        <div class="bk-week-grid">${cells}</div>
      </div>

      ${unslotted.length > 0 ? `
        <div style="margin-top:16px;">
          <div class="task-group-title">Unassigned Week (${unslotted.length})</div>
          ${renderBookshelfHtml(unslotted)}
        </div>
      ` : ''}
    `;
  }

  function renderBookshelfHtml(books) {
    if (books.length === 0) {
      return `
        <div class="card empty-state" style="padding:48px 24px;">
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
      <div class="bk-shelf-grid">
        ${books.map((b) => {
          const meta = STATUS_META[b.status] || STATUS_META.to_read;
          const p = getPillarByIndex(b.pillarIndex);
          const color = p ? safeColor(p.color, '#059669') : 'var(--accent)';
          const cover = safeImg(b.coverUrl);
          const cur = Math.max(0, Number(b.currentPage) || 0);
          const tot = Math.max(0, Number(b.totalPages) || 0);
          const pct = b.status === 'finished' ? 100 : (tot > 0 ? Math.min(100, Math.round((cur / tot) * 100)) : 0);
          const hasTakeaways = Boolean(b.takeaways && b.takeaways.trim());
          const isOpen = expandedTakeaways.has(b.id);
          const weekLabel = Number(b.weekNum) >= 1 && Number(b.weekNum) <= 52 ? padWeek(b.weekNum) : '—';

          return `
            <article class="card bk-card">
              <div class="bk-card-head">
                <button type="button" class="bk-cover" data-bk-edit="${escapeHtml(b.id)}" style="--bk-color:${escapeHtml(color)};" aria-label="Edit ${escapeHtml(b.title)}">
                  ${cover
                    ? `<img src="${escapeHtml(cover)}" alt="${escapeHtml(b.title)}" loading="lazy" data-bk-img-fallback />`
                    : `<span class="bk-monogram tabular">${escapeHtml(bookInitials(b.title))}</span>`}
                </button>
                <div class="bk-card-main">
                  <div class="bk-card-badges">
                    <span class="chip tabular">${weekLabel}</span>
                    <span class="bk-status-chip ${meta.cls}">${escapeHtml(meta.label)}</span>
                  </div>
                  <h3 class="bk-card-title rtl-safe" dir="auto" data-bk-edit="${escapeHtml(b.id)}">${escapeHtml(b.title || 'Untitled Book')}</h3>
                  ${b.author ? `<p class="bk-card-author rtl-safe" dir="auto">${escapeHtml(b.author)}</p>` : ''}
                  ${Number(b.rating) > 0 ? `<div class="bk-stars" aria-label="Rated ${b.rating} out of 5">${renderStarsText(b.rating)}</div>` : ''}
                  <div class="bk-meta-row">
                    ${p ? `<span class="chip"><span class="chip-dot" style="background:${escapeHtml(color)}"></span>${escapeHtml(p.title)}</span>` : ''}
                    ${b.status === 'finished' && b.finishedDate ? `<span class="chip tabular">${escapeHtml(formatFriendlyDate(b.finishedDate))}</span>` : ''}
                  </div>
                </div>
                <button type="button" class="icon-btn sm" data-bk-edit="${escapeHtml(b.id)}" aria-label="Edit book">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>
                </button>
              </div>

              ${(b.status === 'reading' || (tot > 0 && b.status !== 'to_read')) ? `
                <div class="bk-progress-block">
                  <div class="bk-progress-top">
                    <span class="tabular" style="font-size:12px;color:var(--text-muted);">${cur}${tot > 0 ? ` / ${tot}` : ''} pages</span>
                    <span class="tabular" style="font-size:12px;font-weight:700;color:var(--accent-text);">${pct}%</span>
                  </div>
                  <div class="progress-track" style="height:5px;">
                    <div class="progress-fill" style="width:${pct}%"></div>
                  </div>
                  ${b.status === 'reading' ? `
                    <div class="bk-stepper-row">
                      <button type="button" class="btn btn-secondary btn-sm tabular" data-bk-page="${escapeHtml(b.id)}" data-delta="-10">−10</button>
                      <button type="button" class="btn btn-secondary btn-sm tabular" data-bk-page="${escapeHtml(b.id)}" data-delta="10">+10</button>
                    </div>
                  ` : ''}
                </div>
              ` : ''}

              ${hasTakeaways ? `
                <div class="bk-takeaways-wrap">
                  <button type="button" class="bk-takeaways-toggle" data-bk-toggle-notes="${escapeHtml(b.id)}">
                    <span>Key Takeaways</span>
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="transform:rotate(${isOpen ? 180 : 0}deg);transition:transform 140ms;"><path d="m6 9 6 6 6-6"/></svg>
                  </button>
                  ${isOpen ? `<p class="bk-takeaways-body">${escapeHtml(b.takeaways)}</p>` : ''}
                </div>
              ` : ''}
            </article>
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

    container.querySelector('#bkAddBtn')?.addEventListener('click', () => {
      openBookModal(null, { weekNum: getFirstOpenWeek(allBooks), status: statusFilter === 'all' ? 'to_read' : statusFilter });
    });

    container.querySelector('#bkEmptyAddBtn')?.addEventListener('click', () => {
      openBookModal(null, { weekNum: getFirstOpenWeek(allBooks), status: statusFilter === 'all' ? 'reading' : statusFilter });
    });

    container.querySelectorAll('[data-bk-open-week]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openBookModal(null, { weekNum: Number(btn.dataset.bkOpenWeek), status: statusFilter === 'all' ? 'to_read' : statusFilter });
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
        store.upsertRecord('Books', { id: b.id, currentPage: next });
        if (delta > 0 && tot > 0 && next >= tot) {
          ui.toast(`Reached page ${tot} of "${b.title}"!`, 'success', 5500, {
            label: 'Mark Finished',
            onClick: () => store.upsertRecord('Books', { id: b.id, status: 'finished', currentPage: tot, finishedDate: toDateStr() }),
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
        img.remove();
        if (parent) {
          const span = document.createElement('span');
          span.className = 'bk-monogram tabular';
          span.textContent = bookInitials(img.alt);
          parent.appendChild(span);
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
              <label>Rating (1–5)</label>
              <div id="bkRatingPicker" class="bk-rating-picker">
                ${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="bk-star-btn" data-bk-rate="${n}" aria-label="${n} star${n === 1 ? '' : 's'}">${(ui.icons && ui.icons.starFilled) || ''}</button>`).join('')}
              </div>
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
        <div class="modal-footer">
          <button type="button" id="deleteBookBtn" class="btn btn-danger hidden">Delete</button>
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
      let finishedDate = modal.querySelector('#bkFinishedDate').value;
      if (status === 'finished' && !finishedDate) finishedDate = toDateStr();

      const coverUrl = modalCoverMode === 'url'
        ? safeImg(modal.querySelector('#bkCoverUrl').value.trim())
        : safeImg(modalCoverUrl);

      store.upsertRecord('Books', {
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
      });

      close();
      ui.toast(existing ? 'Book updated' : 'Book added', 'success');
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
    pillarSel.value = existing && existing.pillarIndex !== '' && existing.pillarIndex !== undefined ? String(existing.pillarIndex) : '';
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
  window.LifeOS.books = { openBookModal, renderBooksView };
})();
