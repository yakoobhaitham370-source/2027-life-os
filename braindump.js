/**
 * ============================================================================
 * 2027 Life OS — AI Brain Dump (Gemini 2.5 Flash via Apps Script)
 * - Accepts freeform text or browser Speech-to-Text (English / Arabic/Iraqi)
 * - Short-lived sessionStorage draft (2-hour TTL) + failure/partial recovery
 * - Calls backend `brainDump` action (GEMINI_API_KEY lives ONLY in Code.gs)
 * - Interactive Preview modal with RTL/Arabic bidi-safe cards, chips & snippets
 * ============================================================================
 */
(() => {
  'use strict';

  const { store, sync, ui, utils } = window.LifeOS;
  const { escapeHtml, safeColor, uid, toDateStr, formatTime12, safeJsonArray } = utils;

  const DRAFT_KEY = 'lifeos_2027_bd_draft_v1';
  const DRAFT_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
  const SORT_TIMEOUT_MS = 45000; // 45s client-side timeout guard

  const TYPE_OPTIONS = [
    { value: 'habit',   label: 'Habit' },
    { value: 'task',    label: 'Task' },
    { value: 'event',   label: 'Event' },
    { value: 'book',    label: 'Book' },
    { value: 'journal', label: 'Journal' },
  ];

  const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const DEFAULT_ACCENT = '#059669';

  const STOP_WORDS = new Set([
    'a', 'an', 'the', 'to', 'at', 'in', 'on', 'of', 'for', 'and', 'or', 'my',
    'is', 'are', 'be', 'do', 'go', 'with', 'from', 'by', 'this', 'that', 'it',
    'و', 'في', 'من', 'على', 'الى', 'إلى', 'عن', 'مع', 'يا', 'هذا', 'هذه', 'كل',
  ]);

  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition || null;

  let stage = 'input'; // 'input' | 'preview'
  let rawText = '';
  let previewItems = []; // [{ ...item, included: true }]
  let unparsedLines = []; // strings needing user attention
  let isSorting = false;
  let errorMsg = '';
  let draftRestored = false;
  let recognition = null;
  let isRecording = false;
  let speechLang = 'en-US';

  // --------------------------------------------------------------------------
  // SESSION DRAFT PERSISTENCE (2-HOUR TTL)
  // --------------------------------------------------------------------------
  function saveDraft() {
    try {
      const hasData =
        Boolean(String(rawText || '').trim()) ||
        (Array.isArray(previewItems) && previewItems.length > 0) ||
        (Array.isArray(unparsedLines) && unparsedLines.length > 0);
      if (!hasData) {
        sessionStorage.removeItem(DRAFT_KEY);
        return;
      }
      const payload = {
        rawText: String(rawText || ''),
        previewItems: Array.isArray(previewItems) ? previewItems : [],
        stage: stage === 'preview' && previewItems.length > 0 ? 'preview' : 'input',
        unparsedLines: Array.isArray(unparsedLines) ? unparsedLines : [],
        updatedAt: Date.now(),
      };
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }

  function loadDraft() {
    try {
      const raw = sessionStorage.getItem(DRAFT_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') {
        sessionStorage.removeItem(DRAFT_KEY);
        return false;
      }
      const age = Date.now() - Number(parsed.updatedAt || 0);
      if (!Number.isFinite(age) || age < 0 || age > DRAFT_TTL_MS) {
        sessionStorage.removeItem(DRAFT_KEY);
        return false;
      }
      rawText = typeof parsed.rawText === 'string' ? parsed.rawText : '';
      previewItems = Array.isArray(parsed.previewItems)
        ? parsed.previewItems.map((it) => Object.assign({}, it, { included: it.included !== false }))
        : [];
      unparsedLines = Array.isArray(parsed.unparsedLines)
        ? parsed.unparsedLines.map((s) => String(s || '').trim()).filter(Boolean)
        : [];
      stage = parsed.stage === 'preview' && previewItems.length > 0 ? 'preview' : 'input';
      return Boolean(rawText.trim() || previewItems.length > 0 || unparsedLines.length > 0);
    } catch {
      try { sessionStorage.removeItem(DRAFT_KEY); } catch {}
      return false;
    }
  }

  function clearDraft() {
    try {
      sessionStorage.removeItem(DRAFT_KEY);
    } catch {
      // Ignore
    }
  }

  // --------------------------------------------------------------------------
  // TEXT NORMALIZATION & UNPARSED CLAUSE DETECTION (EN + AR/IRAQI)
  // --------------------------------------------------------------------------
  function normalizeText(str) {
    return String(str || '')
      .toLowerCase()
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '') // strip tashkeel & tatweel
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function tokenize(str) {
    const norm = normalizeText(str);
    if (!norm) return [];
    const tokens = [];
    norm.split(' ').forEach((tok) => {
      if (tok.length < 2 || STOP_WORDS.has(tok)) return;
      tokens.push(tok);
      // Add Arabic prefix-stripped stem for better Iraqi/MSA matching
      if (/^[\u0600-\u06FF]+$/.test(tok) && tok.length > 4) {
        const stem = tok.replace(/^(وال|بال|كال|فال|لل|ال)/, '');
        if (stem.length >= 2 && stem !== tok) tokens.push(stem);
      }
    });
    return tokens;
  }

  function splitIntoClauses(text) {
    const src = String(text || '').trim();
    if (!src) return [];
    const ABBR_PLACEHOLDER = '\uE000';
    const protectedSrc = src.replace(/\b(dr|mr|mrs|ms|prof|st|vs|e\.g|i\.e|a\.m|p\.m)\./gi, `$1${ABBR_PLACEHOLDER}`);
    const lines = protectedSrc.split(/\r?\n+/);
    const clauses = [];
    lines.forEach((line) => {
      const trimmedLine = line.trim();
      if (!trimmedLine) return;
      const parts = trimmedLine.split(/[!؟?؛;]+|\.(?=\s|$)|،\s*/);
      parts.forEach((part) => {
        const clean = part
          .replaceAll(ABBR_PLACEHOLDER, '.')
          .replace(/^[-*•\u2022\d\.\)\s]+/, '')
          .trim();
        if (clean.length >= 3) {
          clauses.push(clean);
        } else if (trimmedLine.length < 3 && !clauses.includes(trimmedLine)) {
          clauses.push(trimmedLine.replaceAll(ABBR_PLACEHOLDER, '.'));
        }
      });
    });
    // Fallback if every piece was stripped away (e.g. numbered short lines)
    if (clauses.length === 0) {
      return lines.map((l) => l.replaceAll(ABBR_PLACEHOLDER, '.').trim()).filter(Boolean);
    }
    return Array.from(new Set(clauses));
  }

  function computeUnparsedLines(text, items) {
    const clauses = splitIntoClauses(text);
    if (clauses.length === 0) return [];
    if (!Array.isArray(items) || items.length === 0) return clauses;

    const itemBlobs = items.map((it) => {
      const raw = [
        it.title,
        it.content,
        it.notes,
        it.author,
        it.dueDate,
        it.date,
        it.startTime,
        it.unit,
        Array.isArray(it.tags) ? it.tags.join(' ') : '',
      ].filter(Boolean).join(' ');
      return {
        norm: normalizeText(raw),
        tokens: new Set(tokenize(raw)),
      };
    });

    const unionTokens = new Set();
    itemBlobs.forEach((b) => b.tokens.forEach((t) => unionTokens.add(t)));

    return clauses.filter((clause) => {
      const normClause = normalizeText(clause);
      if (!normClause) return false;

      // Direct substring match either way against any returned item
      const directHit = itemBlobs.some(
        (b) => b.norm && (b.norm.includes(normClause) || (normClause.length >= 4 && b.norm.length >= 4 && normClause.includes(b.norm)))
      );
      if (directHit) return false;

      const cTokens = tokenize(clause);
      if (cTokens.length === 0) return false;

      // Check token overlap against best single item or union across all items
      let bestSingleRatio = 0;
      let unionHits = 0;
      cTokens.forEach((tok) => {
        if (unionTokens.has(tok)) unionHits++;
      });
      itemBlobs.forEach((b) => {
        let hits = 0;
        cTokens.forEach((tok) => {
          if (b.tokens.has(tok)) hits++;
        });
        const ratio = hits / cTokens.length;
        if (ratio > bestSingleRatio) bestSingleRatio = ratio;
      });

      const unionRatio = unionHits / cTokens.length;
      const isMatched = bestSingleRatio >= 0.5 || unionRatio >= 0.6;
      return !isMatched;
    });
  }

  function withTimeout(promise, ms, message) {
    let timer = null;
    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => {
        const err = new Error(message);
        err.code = 'TIMEOUT';
        reject(err);
      }, ms);
    });
    return Promise.race([promise, timeoutPromise]).finally(() => {
      if (timer) clearTimeout(timer);
    });
  }

  async function copyDraftToClipboard() {
    const text = String(rawText || '');
    if (!text.trim()) {
      ui.toast('Nothing to copy yet.', 'default');
      return;
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        ui.toast('Draft copied to clipboard', 'success');
        return;
      }
    } catch {
      // Fallback below
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      if (ok) ui.toast('Draft copied to clipboard', 'success');
      else throw new Error('Copy unavailable');
    } catch {
      ui.toast('Could not copy draft automatically — select text manually.', 'error');
    }
  }

  // --------------------------------------------------------------------------
  // HELPERS
  // --------------------------------------------------------------------------
  function getPillars() {
    return (window.LifeOS.getState().Mandala || [])
      .filter((c) => c.type === 'pillar')
      .sort((a, b) => Number(a.pillarIndex) - Number(b.pillarIndex));
  }

  function getPillarByIndex(idx) {
    if (idx === '' || idx === null || idx === undefined) return null;
    return getPillars().find((p) => Number(p.pillarIndex) === Number(idx)) || null;
  }

  function formatScheduleSummary(days) {
    if (!Array.isArray(days) || days.length === 0 || days.length === 7) return 'Every day';
    return days.map((d) => DAY_SHORT[Number(d)] || '').filter(Boolean).join(', ');
  }

  function buildMetaSummary(item) {
    const chips = [];
    if (item.type === 'habit') {
      chips.push(formatScheduleSummary(item.scheduleDays));
      if (item.habitType === 'numeric') {
        chips.push(`${item.targetValue || 1}${item.unit ? ' ' + item.unit : ''}`);
      } else {
        chips.push('Check-in');
      }
    } else if (item.type === 'task') {
      if (item.dueDate) chips.push(item.dueDate);
      if (item.startTime) chips.push(formatTime12(item.startTime) + (item.endTime ? '–' + formatTime12(item.endTime) : ''));
      if (item.priority) chips.push(item.priority.charAt(0).toUpperCase() + item.priority.slice(1));
    } else if (item.type === 'event') {
      if (item.date) chips.push(item.date);
      if (item.startTime) chips.push(formatTime12(item.startTime) + (item.endTime ? '–' + formatTime12(item.endTime) : ''));
      if (!item.startTime) chips.push('All day');
    } else if (item.type === 'book') {
      if (item.author) chips.push(item.author);
      if (Number(item.totalPages) > 0) chips.push(`${item.totalPages}p`);
      chips.push(String(item.status || 'to_read').replace('_', ' '));
    } else if (item.type === 'journal') {
      chips.push(`Field: ${item.field || 'notes'}`);
      if (item.mood) chips.push(`Mood ${item.mood}/5`);
      if (item.energy) chips.push(`Energy ${item.energy}/5`);
      if (Array.isArray(item.tags) && item.tags.length > 0) {
        chips.push(item.tags.map((t) => `#${String(t).replace(/^#/, '')}`).join(' '));
      }
    }
    return chips;
  }

  function renderRecoveryBoxHtml() {
    if (!errorMsg && unparsedLines.length === 0) return '';
    const title = errorMsg ? 'Unparsed / Needs Attention' : 'Partial Match — Review Unparsed Lines';
    const showLines = unparsedLines.length > 0;
    return `
      <div class="bd-recovery-box rtl-safe" dir="auto" role="alert">
        <div class="bd-recovery-head" dir="ltr">
          <div class="bd-recovery-title">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>
            <span>${escapeHtml(title)}</span>
          </div>
          <div class="bd-recovery-actions">
            <button type="button" class="btn btn-secondary btn-sm" id="bdRetrySortBtn"${isSorting ? ' disabled' : ''}>Retry Sort</button>
            <button type="button" class="btn btn-ghost btn-sm" id="bdCopyDraftBtn">Copy Draft</button>
          </div>
        </div>
        ${errorMsg ? `<p class="bd-recovery-msg rtl-safe" dir="auto">${escapeHtml(errorMsg)}</p>` : ''}
        ${showLines ? `
          <ul class="bd-unparsed-list" aria-label="Unparsed lines">
            ${unparsedLines.map((line) => `<li class="bd-unparsed-item rtl-safe" dir="auto">${escapeHtml(line)}</li>`).join('')}
          </ul>
        ` : ''}
      </div>
    `;
  }

  function bindRecoveryActions(container) {
    container.querySelector('#bdRetrySortBtn')?.addEventListener('click', () => {
      runBrainDumpSort();
    });
    container.querySelector('#bdCopyDraftBtn')?.addEventListener('click', () => {
      copyDraftToClipboard();
    });
  }

  function stopSpeech() {
    if (recognition && isRecording) {
      try { recognition.stop(); } catch {}
    }
    isRecording = false;
  }

  // --------------------------------------------------------------------------
  // MODAL SHELL
  // --------------------------------------------------------------------------
  function ensureModal() {
    let modal = document.getElementById('brainDumpModal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'brainDumpModal';
    modal.className = 'modal-backdrop hidden';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'bdModalTitle');
    modal.innerHTML = `
      <div class="modal bd-modal">
        <div class="modal-header">
          <div>
            <h2 id="bdModalTitle">AI Brain Dump</h2>
            <p class="card-subtitle" style="margin-top:2px;">Write or dictate in English or Arabic/Iraqi — Gemini sorts it for review</p>
          </div>
          <button type="button" class="icon-btn sm" id="closeBdModalBtn" aria-label="Close AI Brain Dump">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </div>
        <div class="modal-body" id="bdModalBody"></div>
        <div class="modal-footer" id="bdModalFooter"></div>
      </div>
    `;
    document.body.appendChild(modal);

    const close = () => {
      stopSpeech();
      saveDraft();
      modal.classList.add('hidden');
    };
    modal.addEventListener('click', (e) => {
      if (e.target === modal) close();
    });
    modal.querySelector('#closeBdModalBtn').addEventListener('click', close);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !modal.classList.contains('hidden')) {
        stopSpeech();
        saveDraft();
      }
    });
    return modal;
  }

  // --------------------------------------------------------------------------
  // RENDER MODAL
  // --------------------------------------------------------------------------
  function renderModal() {
    const modal = ensureModal();
    const body = modal.querySelector('#bdModalBody');
    const footer = modal.querySelector('#bdModalFooter');

    if (stage === 'input') {
      body.innerHTML = `
        ${draftRestored && !errorMsg && unparsedLines.length === 0
          ? `<div class="bd-draft-note rtl-safe" dir="auto"><span>Draft restored from this session (expires after 2h).</span></div>`
          : ''}
        ${renderRecoveryBoxHtml()}

        <div class="field">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <label for="bdTextInput" style="margin:0;">Dump everything on your mind</label>
            ${SpeechRec ? `
              <div style="display:inline-flex;align-items:center;gap:6px;">
                <select id="bdSpeechLang" class="select select-compact" aria-label="Dictation language" style="min-height:34px;padding:0 8px;width:auto;">
                  <option value="en-US"${speechLang === 'en-US' ? ' selected' : ''}>EN</option>
                  <option value="ar-IQ"${speechLang === 'ar-IQ' ? ' selected' : ''}>عربي (IQ)</option>
                </select>
                <button type="button" id="bdMicBtn" class="btn btn-secondary btn-sm bd-mic-btn${isRecording ? ' recording' : ''}" title="${isRecording ? 'Stop dictation' : 'Dictate with microphone'}">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>
                  <span>${isRecording ? 'Listening…' : 'Dictate'}</span>
                </button>
              </div>
            ` : ''}
          </div>
          <textarea
            id="bdTextInput"
            class="textarea bd-textarea rtl-safe"
            rows="6"
            maxlength="6000"
            dir="auto"
            placeholder="Go to pharmacy at 3pm every day. Buy 2 chocolate Sunday 9am. Read Atomic Habits 320p. Grateful for a calm shift.&#10;أو بالعربي: اروح للصيدلية يومية الساعة 3، اشتري كاكو الأحد الصبح..."
            ${isSorting ? 'disabled' : ''}
          >${escapeHtml(rawText)}</textarea>
          <span class="field-hint">Items are sorted into <strong>Habit</strong>, <strong>Task</strong>, <strong>Event</strong>, <strong>Book</strong>, or <strong>Journal</strong> for you to preview before saving. Nothing is added until you click <strong>Add All</strong>.</span>
        </div>
      `;

      footer.innerHTML = `
        <button type="button" class="btn btn-ghost" id="bdCancelBtn">Cancel</button>
        <div class="modal-footer-right">
          <button type="button" class="btn btn-primary" id="bdSortBtn"${isSorting ? ' disabled' : ''}>
            ${isSorting ? 'Sorting with AI…' : 'Sort with AI'}
          </button>
        </div>
      `;

      bindRecoveryActions(body);

      const textarea = body.querySelector('#bdTextInput');
      textarea?.addEventListener('input', (e) => {
        rawText = e.target.value;
        saveDraft();
      });

      body.querySelector('#bdSpeechLang')?.addEventListener('change', (e) => {
        speechLang = e.target.value;
      });

      body.querySelector('#bdMicBtn')?.addEventListener('click', () => toggleSpeech(textarea));
      footer.querySelector('#bdCancelBtn')?.addEventListener('click', () => {
        stopSpeech();
        saveDraft();
        modal.classList.add('hidden');
      });
      footer.querySelector('#bdSortBtn')?.addEventListener('click', runBrainDumpSort);
      return;
    }

    // STAGE 2: PREVIEW & REVIEW
    const includedCount = previewItems.filter((it) => it.included).length;

    body.innerHTML = `
      ${renderRecoveryBoxHtml()}

      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
        <span style="font-size:13px;font-weight:600;color:var(--text-secondary);">
          Review sorted items (<span class="tabular">${includedCount}/${previewItems.length}</span> selected)
        </span>
        <button type="button" class="btn btn-ghost btn-sm" id="bdToggleAllBtn">
          ${includedCount === previewItems.length ? 'Uncheck All' : 'Check All'}
        </button>
      </div>

      ${previewItems.length === 0
        ? `<div class="empty-state" style="padding:28px 16px;">
            <h3>No items left</h3>
            <p>Go back to edit your brain dump or add more details.</p>
          </div>`
        : `<div class="bd-preview-list">
            ${previewItems.map((item, idx) => {
              const pillar = getPillarByIndex(item.pillarIndex);
              const metaChips = buildMetaSummary(item);
              const snippet = item.type === 'journal' && item.content && String(item.content).trim() !== String(item.title || '').trim()
                ? String(item.content).trim()
                : (item.notes && String(item.notes).trim() ? String(item.notes).trim() : '');
              return `
                <div class="bd-item-card rtl-safe${item.included ? '' : ' unchecked'}" dir="auto" data-bd-idx="${idx}">
                  <div class="bd-item-top" dir="ltr">
                    <input type="checkbox" class="bd-item-check" data-bd-check="${idx}"${item.included ? ' checked' : ''} aria-label="Include item ${idx + 1}" />
                    <select class="select bd-type-select" data-bd-type="${idx}" aria-label="Item type">
                      ${TYPE_OPTIONS.map((opt) => `<option value="${opt.value}"${item.type === opt.value ? ' selected' : ''}>${opt.label}</option>`).join('')}
                    </select>
                    <button type="button" class="icon-btn sm" data-bd-remove="${idx}" aria-label="Remove item" title="Remove">×</button>
                  </div>
                  <input type="text" class="input bd-title-input rtl-safe" dir="auto" data-bd-title="${idx}" value="${escapeHtml(item.title)}" maxlength="200" aria-label="Item title" />
                  ${snippet ? `<div class="bd-content-snippet rtl-safe" dir="auto">${escapeHtml(snippet)}</div>` : ''}
                  <div class="bd-meta-line">
                    ${metaChips.map((c) => `<span class="chip tabular rtl-safe" dir="auto">${escapeHtml(c)}</span>`).join('')}
                    ${pillar ? `<span class="chip rtl-safe" dir="auto"><span class="chip-dot" style="background:${escapeHtml(safeColor(pillar.color, DEFAULT_ACCENT))};"></span>${escapeHtml(pillar.title)}</span>` : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>`}
    `;

    footer.innerHTML = `
      <button type="button" class="btn btn-secondary" id="bdBackBtn">← Back to Edit</button>
      <div class="modal-footer-right">
        <button type="button" class="btn btn-primary" id="bdCommitBtn"${includedCount === 0 ? ' disabled' : ''}>
          Add All (${includedCount})
        </button>
      </div>
    `;

    bindRecoveryActions(body);

    body.querySelector('#bdToggleAllBtn')?.addEventListener('click', () => {
      const checkAll = includedCount < previewItems.length;
      previewItems.forEach((it) => { it.included = checkAll; });
      saveDraft();
      renderModal();
    });

    body.querySelectorAll('[data-bd-check]').forEach((chk) => {
      chk.addEventListener('change', (e) => {
        const idx = Number(e.target.dataset.bdCheck);
        if (previewItems[idx]) {
          previewItems[idx].included = e.target.checked;
          saveDraft();
          renderModal();
        }
      });
    });

    body.querySelectorAll('[data-bd-type]').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        const idx = Number(e.target.dataset.bdType);
        const item = previewItems[idx];
        if (!item) return;
        const nextType = e.target.value;
        const today = toDateStr();
        item.type = nextType;
        if (nextType === 'habit' && !Array.isArray(item.scheduleDays)) item.scheduleDays = [0, 1, 2, 3, 4, 5, 6];
        if (nextType === 'event' && !item.date) item.date = item.dueDate || today;
        if (nextType === 'task' && !item.dueDate && item.date) item.dueDate = item.date;
        if (nextType === 'task' && !item.priority) item.priority = 'medium';
        if (nextType === 'book' && !item.status) item.status = 'to_read';
        if (nextType === 'journal') {
          if (!item.field) item.field = 'notes';
          if (!item.content) item.content = item.title;
        }
        saveDraft();
        renderModal();
      });
    });

    body.querySelectorAll('[data-bd-title]').forEach((inp) => {
      inp.addEventListener('input', (e) => {
        const idx = Number(e.target.dataset.bdTitle);
        if (previewItems[idx]) {
          previewItems[idx].title = e.target.value;
          if (previewItems[idx].type === 'journal' && !previewItems[idx].contentEdited) {
            previewItems[idx].content = e.target.value;
          }
          saveDraft();
        }
      });
    });

    body.querySelectorAll('[data-bd-remove]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.bdRemove);
        previewItems.splice(idx, 1);
        saveDraft();
        renderModal();
      });
    });

    footer.querySelector('#bdBackBtn')?.addEventListener('click', () => {
      errorMsg = '';
      stage = 'input';
      saveDraft();
      renderModal();
    });

    footer.querySelector('#bdCommitBtn')?.addEventListener('click', commitPreviewItems);
  }

  // --------------------------------------------------------------------------
  // SPEECH-TO-TEXT
  // --------------------------------------------------------------------------
  function toggleSpeech(textarea) {
    if (!SpeechRec) return;
    if (isRecording) {
      stopSpeech();
      renderModal();
      return;
    }

    try {
      recognition = new SpeechRec();
      recognition.lang = speechLang;
      recognition.continuous = true;
      recognition.interimResults = false;

      recognition.onstart = () => {
        isRecording = true;
        errorMsg = '';
        renderModal();
      };

      recognition.onresult = (event) => {
        let added = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          if (event.results[i].isFinal && event.results[i][0]) {
            added += event.results[i][0].transcript + ' ';
          }
        }
        const clean = added.trim();
        if (clean) {
          rawText = rawText.trim() ? `${rawText.trim()} ${clean}` : clean;
          saveDraft();
          const inp = document.getElementById('bdTextInput');
          if (inp) inp.value = rawText;
        }
      };

      recognition.onerror = (event) => {
        isRecording = false;
        if (event.error && event.error !== 'no-speech' && event.error !== 'aborted') {
          errorMsg = `Microphone error: ${event.error}`;
          unparsedLines = computeUnparsedLines(rawText, previewItems);
          saveDraft();
        }
        renderModal();
      };

      recognition.onend = () => {
        isRecording = false;
        if (stage === 'input' && !document.getElementById('brainDumpModal')?.classList.contains('hidden')) {
          renderModal();
        }
      };

      recognition.start();
    } catch (err) {
      isRecording = false;
      errorMsg = err.message || 'Could not start speech recognition.';
      saveDraft();
      renderModal();
    }
  }

  // --------------------------------------------------------------------------
  // SORT WITH AI + FAILURE / PARTIAL RECOVERY
  // --------------------------------------------------------------------------
  async function runBrainDumpSort() {
    stopSpeech();
    draftRestored = false;
    const cleaned = rawText.trim();
    if (!cleaned) {
      errorMsg = 'Write or dictate at least one thought first.';
      unparsedLines = [];
      saveDraft();
      renderModal();
      return;
    }
    if (!window.LifeOS.isConfigured()) {
      errorMsg = 'Connect your Apps Script Web App URL & Secret Sync Key in Settings first.';
      unparsedLines = computeUnparsedLines(cleaned, []);
      stage = 'input';
      saveDraft();
      renderModal();
      return;
    }
    if (!navigator.onLine) {
      errorMsg = 'You are offline. Your draft is saved in this session — retry once connected.';
      unparsedLines = computeUnparsedLines(cleaned, []);
      stage = 'input';
      saveDraft();
      renderModal();
      return;
    }

    isSorting = true;
    errorMsg = '';
    saveDraft();
    renderModal();

    const pillars = getPillars().map((p) => ({ index: Number(p.pillarIndex), title: p.title }));
    const existingHabits = Array.from(new Set(
      store.getActive('Habits')
        .map((h) => String((h && h.title) || '').trim().slice(0, 120))
        .filter(Boolean)
    )).slice(0, 60);
    const existingBooks = Array.from(new Set(
      store.getActive('Books')
        .map((b) => String((b && b.title) || '').trim().slice(0, 120))
        .filter(Boolean)
    )).slice(0, 60);
    const tz = (window.LifeOS.getState()._meta && window.LifeOS.getState()._meta.calendarTimeZone)
      || (Intl.DateTimeFormat().resolvedOptions().timeZone)
      || 'Asia/Baghdad';

    try {
      const res = await withTimeout(
        sync.apiPost({
          action: 'brainDump',
          text: cleaned,
          today: toDateStr(),
          timezone: tz,
          pillars,
          existingHabits,
          existingBooks,
        }),
        SORT_TIMEOUT_MS,
        'AI sorting timed out after 45s. Your draft is safe — retry or copy it below.'
      );

      const items = res && Array.isArray(res.items) ? res.items : [];
      const unmatched = computeUnparsedLines(cleaned, items);

      if (items.length === 0) {
        errorMsg = 'Gemini returned no actionable items. Try splitting thoughts onto separate lines or adding more detail.';
        unparsedLines = unmatched.length > 0 ? unmatched : splitIntoClauses(cleaned);
        stage = 'input';
        saveDraft();
        return;
      }

      previewItems = items.map((it) => Object.assign({}, it, { included: true }));
      unparsedLines = unmatched;
      errorMsg = '';
      stage = 'preview';
      saveDraft();
    } catch (err) {
      errorMsg = err && err.message ? err.message : 'Failed to sort brain dump. Your draft is safe.';
      unparsedLines = computeUnparsedLines(cleaned, []);
      stage = 'input';
      saveDraft();
    } finally {
      isSorting = false;
      renderModal();
    }
  }

  // --------------------------------------------------------------------------
  // COMMIT ITEMS TO EXISTING STORE TABLES
  // --------------------------------------------------------------------------
  function commitPreviewItems() {
    const selected = previewItems.filter((it) => it.included && String(it.title || '').trim());
    if (selected.length === 0) return;

    const today = toDateStr();
    const counts = { habit: 0, task: 0, event: 0, book: 0, journal: 0 };
    const journalBatch = [];

    selected.forEach((item) => {
      const title = String(item.title || '').trim();
      const pillar = getPillarByIndex(item.pillarIndex);
      const color = pillar ? safeColor(pillar.color, DEFAULT_ACCENT) : DEFAULT_ACCENT;

      if (item.type === 'habit') {
        const sched = Array.isArray(item.scheduleDays) && item.scheduleDays.length > 0
          ? item.scheduleDays
          : [0, 1, 2, 3, 4, 5, 6];
        store.upsertRecord('Habits', {
          id: uid('habit'),
          title,
          type: item.habitType === 'numeric' ? 'numeric' : 'boolean',
          targetValue: item.habitType === 'numeric' ? Math.max(0.5, Number(item.targetValue) || 1) : 1,
          unit: item.habitType === 'numeric' ? String(item.unit || '').trim() : '',
          scheduleDaysJson: JSON.stringify(sched),
          mandalaGoalId: pillar ? pillar.cellId : '',
          color,
          deleted: false,
        });
        counts.habit++;
      } else if (item.type === 'task') {
        store.upsertRecord('Tasks', {
          id: uid('task'),
          title,
          dueDate: item.dueDate || '',
          startTime: item.startTime || '',
          endTime: item.endTime || '',
          priority: ['low', 'medium', 'high'].includes(item.priority) ? item.priority : 'medium',
          recurrence: 'none',
          subtasksJson: '[]',
          mandalaGoalId: pillar ? pillar.cellId : '',
          completed: false,
          completedAt: '',
          deleted: false,
        });
        counts.task++;
      } else if (item.type === 'event') {
        store.upsertRecord('CalendarEvents', {
          id: uid('evt'),
          googleEventId: '',
          title,
          date: item.date || today,
          startTime: item.startTime || '',
          endTime: item.endTime || '',
          notes: String(item.notes || '').trim(),
          source: 'app',
          deleted: false,
        });
        counts.event++;
      } else if (item.type === 'book') {
        store.upsertRecord('Books', {
          id: uid('book'),
          weekNum: '',
          title,
          author: String(item.author || '').trim(),
          status: ['to_read', 'reading', 'finished'].includes(item.status) ? item.status : 'to_read',
          currentPage: 0,
          totalPages: Number(item.totalPages) > 0 ? Number(item.totalPages) : '',
          pillarIndex: item.pillarIndex !== '' && item.pillarIndex !== undefined ? Number(item.pillarIndex) : '',
          rating: '',
          coverUrl: '',
          takeaways: '',
          finishedDate: item.status === 'finished' ? today : '',
          deleted: false,
        });
        counts.book++;
      } else if (item.type === 'journal') {
        journalBatch.push(item);
        counts.journal++;
      }
    });

    if (journalBatch.length > 0) {
      const existing = store.getActive('JournalMeta').find((j) => j.date === today);
      const merged = existing
        ? Object.assign({}, existing, { deleted: false })
        : {
            id: `journal_${today}`,
            date: today,
            mood: '',
            energy: '',
            wins: '',
            gratitude: '',
            reflection: '',
            notes: '',
            tagsJson: '[]',
            photoDriveUrl: '',
            docId: '',
            deleted: false,
          };

      const tagsSet = new Set(
        safeJsonArray(merged.tagsJson)
          .map((t) => String(t || '').trim().toLowerCase().replace(/^#/, ''))
          .filter(Boolean)
      );

      journalBatch.forEach((jb) => {
        const field = ['wins', 'gratitude', 'reflection', 'notes'].includes(jb.field) ? jb.field : 'notes';
        const textVal = String(jb.content || jb.title || '').trim();
        if (textVal) {
          const prev = String(merged[field] || '').trim();
          merged[field] = prev ? `${prev}\n\n${textVal}` : textVal;
        }
        if (jb.mood && !merged.mood) merged.mood = Number(jb.mood);
        if (jb.energy && !merged.energy) merged.energy = Number(jb.energy);
        if (Array.isArray(jb.tags)) {
          jb.tags.forEach((t) => {
            const clean = String(t || '').trim().toLowerCase().replace(/^#/, '');
            if (clean) tagsSet.add(clean);
          });
        }
      });

      merged.tagsJson = JSON.stringify(Array.from(tagsSet));
      store.upsertRecord('JournalMeta', merged);
    }

    // Clear state & sessionStorage draft ONLY after commit succeeds
    const total = selected.length;
    const parts = Object.entries(counts)
      .filter(([, n]) => n > 0)
      .map(([k, n]) => `${n} ${k}${n === 1 ? '' : 's'}`);

    rawText = '';
    previewItems = [];
    unparsedLines = [];
    stage = 'input';
    errorMsg = '';
    draftRestored = false;
    clearDraft();
    stopSpeech();
    document.getElementById('brainDumpModal')?.classList.add('hidden');
    ui.renderCurrentView();
    ui.toast(`Added ${total} item${total === 1 ? '' : 's'} (${parts.join(', ')})`, 'success', 4200);
  }

  function openModal(options = {}) {
    errorMsg = '';
    draftRestored = false;
    // Restore session draft if present and within the 2-hour TTL
    const hasInMemory = Boolean(rawText.trim() || previewItems.length > 0 || unparsedLines.length > 0);
    if (!hasInMemory) {
      draftRestored = loadDraft();
    } else {
      stage = previewItems.length > 0 ? 'preview' : 'input';
    }
    if (options && options.autoVoice) {
      stage = 'input';
    }
    const modal = ensureModal();
    renderModal();
    modal.classList.remove('hidden');
    if (stage === 'input') {
      if (options && options.autoVoice && SpeechRec && !isRecording) {
        setTimeout(() => {
          const ta = modal.querySelector('#bdTextInput');
          if (!isRecording) toggleSpeech(ta);
        }, 120);
      } else {
        setTimeout(() => modal.querySelector('#bdTextInput')?.focus(), 60);
      }
    }
  }

  window.LifeOS.brainDump = { openModal };

  // Handle cold-boot #braindump (or #braindump?voice=1) deep link from Android widgets
  const pending = window.LifeOS._pendingBrainDump;
  const hashRaw = (location.hash || '').replace(/^#/, '');
  const hashRoute = hashRaw.split('?')[0].trim().toLowerCase();
  const hashQuery = hashRaw.includes('?') ? hashRaw.slice(hashRaw.indexOf('?')) : '';
  if (pending || hashRoute === 'braindump') {
    window.LifeOS._pendingBrainDump = null;
    const autoVoice = Boolean(
      (pending && pending.autoVoice) || /[?&](voice|mic)=1\b/i.test(hashQuery)
    );
    setTimeout(() => openModal({ autoVoice }), 40);
  }
})();
