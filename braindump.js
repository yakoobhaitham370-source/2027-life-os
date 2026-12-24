/**
 * ============================================================================
 * 2027 Life OS — AI Brain Dump (Gemini 2.5 Flash via Apps Script)
 * - Accepts freeform text or browser Speech-to-Text (English / Arabic/Iraqi)
 * - Calls backend `brainDump` action (GEMINI_API_KEY lives ONLY in Code.gs)
 * - Interactive Preview modal: toggle checkboxes, change item type, edit title,
 *   remove items, then 1-click "Add All" into existing store tables.
 * ============================================================================
 */
(() => {
  'use strict';

  const { store, sync, ui, utils } = window.LifeOS;
  const { escapeHtml, safeColor, uid, toDateStr, formatTime12, safeJsonArray } = utils;

  const TYPE_OPTIONS = [
    { value: 'habit',   label: 'Habit' },
    { value: 'task',    label: 'Task' },
    { value: 'event',   label: 'Event' },
    { value: 'book',    label: 'Book' },
    { value: 'journal', label: 'Journal' },
  ];

  const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const DEFAULT_ACCENT = '#059669';

  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition || null;

  let stage = 'input'; // 'input' | 'preview'
  let rawText = '';
  let previewItems = []; // [{ ...item, included: true }]
  let isSorting = false;
  let errorMsg = '';
  let recognition = null;
  let isRecording = false;
  let speechLang = 'en-US';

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
        chips.push(item.tags.map((t) => `#${t}`).join(' '));
      }
    }
    return chips;
  }

  function stopSpeech() {
    if (recognition && isRecording) {
      try { recognition.stop(); } catch {}
    }
    isRecording = false;
  }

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
      modal.classList.add('hidden');
    };
    modal.addEventListener('click', (e) => {
      if (e.target === modal) close();
    });
    modal.querySelector('#closeBdModalBtn').addEventListener('click', close);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !modal.classList.contains('hidden')) {
        stopSpeech();
      }
    });
    return modal;
  }

  function renderModal() {
    const modal = ensureModal();
    const body = modal.querySelector('#bdModalBody');
    const footer = modal.querySelector('#bdModalFooter');

    if (stage === 'input') {
      body.innerHTML = `
        ${errorMsg ? `<div class="notice-banner danger"><span>${escapeHtml(errorMsg)}</span></div>` : ''}

        <div class="field">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <label for="bdTextInput" style="margin:0;">Dump everything on your mind</label>
            ${SpeechRec ? `
              <div style="display:inline-flex;align-items:center;gap:6px;">
                <select id="bdSpeechLang" class="select" aria-label="Dictation language" style="min-height:34px;padding:0 8px;width:auto;font-size:12px;">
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
            class="textarea bd-textarea"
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

      const textarea = body.querySelector('#bdTextInput');
      textarea?.addEventListener('input', (e) => { rawText = e.target.value; });

      body.querySelector('#bdSpeechLang')?.addEventListener('change', (e) => {
        speechLang = e.target.value;
      });

      body.querySelector('#bdMicBtn')?.addEventListener('click', () => toggleSpeech(textarea));
      footer.querySelector('#bdCancelBtn')?.addEventListener('click', () => {
        stopSpeech();
        modal.classList.add('hidden');
      });
      footer.querySelector('#bdSortBtn')?.addEventListener('click', runBrainDumpSort);
      return;
    }

    // STAGE 2: PREVIEW & REVIEW
    const includedCount = previewItems.filter((it) => it.included).length;

    body.innerHTML = `
      ${errorMsg ? `<div class="notice-banner danger"><span>${escapeHtml(errorMsg)}</span></div>` : ''}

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
              return `
                <div class="bd-item-card${item.included ? '' : ' unchecked'}" data-bd-idx="${idx}">
                  <div class="bd-item-top">
                    <input type="checkbox" class="bd-item-check" data-bd-check="${idx}"${item.included ? ' checked' : ''} aria-label="Include item ${idx + 1}" />
                    <select class="select bd-type-select" data-bd-type="${idx}" aria-label="Item type">
                      ${TYPE_OPTIONS.map((opt) => `<option value="${opt.value}"${item.type === opt.value ? ' selected' : ''}>${opt.label}</option>`).join('')}
                    </select>
                    <button type="button" class="icon-btn sm" data-bd-remove="${idx}" aria-label="Remove item" title="Remove">×</button>
                  </div>
                  <input type="text" class="input bd-title-input" dir="auto" data-bd-title="${idx}" value="${escapeHtml(item.title)}" maxlength="200" aria-label="Item title" />
                  <div class="bd-meta-line">
                    ${metaChips.map((c) => `<span class="chip tabular">${escapeHtml(c)}</span>`).join('')}
                    ${pillar ? `<span class="chip"><span class="chip-dot" style="background:${escapeHtml(safeColor(pillar.color, DEFAULT_ACCENT))};"></span>${escapeHtml(pillar.title)}</span>` : ''}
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

    body.querySelector('#bdToggleAllBtn')?.addEventListener('click', () => {
      const checkAll = includedCount < previewItems.length;
      previewItems.forEach((it) => { it.included = checkAll; });
      renderModal();
    });

    body.querySelectorAll('[data-bd-check]').forEach((chk) => {
      chk.addEventListener('change', (e) => {
        const idx = Number(e.target.dataset.bdCheck);
        if (previewItems[idx]) {
          previewItems[idx].included = e.target.checked;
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
        }
      });
    });

    body.querySelectorAll('[data-bd-remove]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.bdRemove);
        previewItems.splice(idx, 1);
        renderModal();
      });
    });

    footer.querySelector('#bdBackBtn')?.addEventListener('click', () => {
      errorMsg = '';
      stage = 'input';
      renderModal();
    });

    footer.querySelector('#bdCommitBtn')?.addEventListener('click', commitPreviewItems);
  }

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
          const inp = document.getElementById('bdTextInput');
          if (inp) inp.value = rawText;
        }
      };

      recognition.onerror = (event) => {
        isRecording = false;
        if (event.error && event.error !== 'no-speech' && event.error !== 'aborted') {
          errorMsg = `Microphone error: ${event.error}`;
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
      renderModal();
    }
  }

  async function runBrainDumpSort() {
    stopSpeech();
    const cleaned = rawText.trim();
    if (!cleaned) {
      errorMsg = 'Write or dictate at least one thought first.';
      renderModal();
      return;
    }
    if (!window.LifeOS.isConfigured()) {
      errorMsg = 'Connect your Apps Script Web App URL & Secret Sync Key in Settings first.';
      renderModal();
      return;
    }
    if (!navigator.onLine) {
      errorMsg = 'You are offline. AI Brain Dump requires an internet connection.';
      renderModal();
      return;
    }

    isSorting = true;
    errorMsg = '';
    renderModal();

    const pillars = getPillars().map((p) => ({ index: Number(p.pillarIndex), title: p.title }));
    const tz = (window.LifeOS.getState()._meta && window.LifeOS.getState()._meta.calendarTimeZone)
      || (Intl.DateTimeFormat().resolvedOptions().timeZone)
      || 'Asia/Baghdad';

    try {
      const res = await sync.apiPost({
        action: 'brainDump',
        text: cleaned,
        today: toDateStr(),
        timezone: tz,
        pillars,
      });

      const items = Array.isArray(res.items) ? res.items : [];
      if (items.length === 0) {
        errorMsg = 'Gemini could not find any actionable items. Try being slightly more specific.';
        isSorting = false;
        renderModal();
        return;
      }

      previewItems = items.map((it) => Object.assign({}, it, { included: true }));
      stage = 'preview';
    } catch (err) {
      errorMsg = err.message || 'Failed to sort brain dump.';
    } finally {
      isSorting = false;
      renderModal();
    }
  }

  function commitPreviewItems() {
    const selected = previewItems.filter((it) => it.included && String(it.title || '').trim());
    if (selected.length === 0) return;

    const today = toDateStr();
    const counts = { habit: 0, task: 0, event: 0, book: 0, journal: 0 };

    // Accumulate journal items into a single upsert for today so fields merge cleanly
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

    // Reset state & close
    const total = selected.length;
    const parts = Object.entries(counts)
      .filter(([, n]) => n > 0)
      .map(([k, n]) => `${n} ${k}${n === 1 ? '' : 's'}`);

    rawText = '';
    previewItems = [];
    stage = 'input';
    errorMsg = '';
    stopSpeech();
    document.getElementById('brainDumpModal')?.classList.add('hidden');
    ui.renderCurrentView();
    ui.toast(`Added ${total} item${total === 1 ? '' : 's'} (${parts.join(', ')})`, 'success', 4200);
  }

  function openModal() {
    errorMsg = '';
    stage = previewItems.length > 0 ? 'preview' : 'input';
    const modal = ensureModal();
    renderModal();
    modal.classList.remove('hidden');
    if (stage === 'input') {
      setTimeout(() => modal.querySelector('#bdTextInput')?.focus(), 60);
    }
  }

  window.LifeOS.brainDump = { openModal };
})();
