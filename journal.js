/**
 * ============================================================================
 * 2027 Life OS — Structured Journal & Client-Side Media Compressor (Phase 4)
 * - Daily structured form: Mood (1-5), Energy (1-5), Top Wins, Gratitude,
 *   Reflection / Lessons, Free Notes, Tags, Optional Photo Upload
 * - Client-side Canvas compression (max 1200px wide, JPEG 0.78) -> Google Drive
 * - Automatic monthly Google Docs sync (`2027_Journal_YYYY-MM`)
 * - Searchable past entries filtered by text, mood, or tag
 * ============================================================================
 */
(() => {
  'use strict';

  const { store, sync, ui, utils } = window.LifeOS;
  const { escapeHtml, toDateStr, addDays, parseLocalDate, safeJsonArray } = utils;

  const MOODS = ui.moods || [];
  const ENERGIES = ui.energies || [];
  const CAMERA_ICON = (ui.icons && ui.icons.camera) || '';

  // --------------------------------------------------------------------------
  // SHARED CLIENT-SIDE IMAGE COMPRESSOR & DRIVE UPLOADER
  // Reused by both Journal and Vision Board.
  // --------------------------------------------------------------------------
  function compressImage(file, maxWidth = 1200, quality = 0.78) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type || !file.type.startsWith('image/')) {
        reject(new Error('Please select a valid image file.'));
        return;
      }

      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Could not decode image.'));
        img.onload = () => {
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (w > maxWidth) {
            h = Math.round((h * maxWidth) / w);
            w = maxWidth;
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          // White backdrop prevents transparent PNGs from turning black in JPEG
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);

          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          const approxBytes = Math.round(((dataUrl.split(',')[1] || '').length * 3) / 4);
          resolve({
            dataUrl,
            mimeType: 'image/jpeg',
            width: w,
            height: h,
            sizeKb: Math.max(1, Math.round(approxBytes / 1024)),
            originalKb: Math.max(1, Math.round(file.size / 1024)),
          });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function compressAndUploadImage(file, namePrefix = 'lifeos_photo') {
    const compressed = await compressImage(file, 1200, 0.78);
    const safeBase = `${namePrefix}_${toDateStr()}_${Date.now().toString(36)}.jpg`;

    if (window.LifeOS.isConfigured() && navigator.onLine) {
      const res = await sync.apiPost({
        action: 'uploadImage',
        base64: compressed.dataUrl,
        mimeType: compressed.mimeType,
        fileName: safeBase,
      });
      return {
        url: res.url || res.directUrl,
        directUrl: res.directUrl || '',
        viewUrl: res.viewUrl || '',
        fileId: res.fileId || '',
        isLocalFallback: false,
        warning: res.warning || null,
        sizeKb: compressed.sizeKb,
        originalKb: compressed.originalKb,
      };
    }

    // Offline / unconfigured fallback: store compressed JPEG locally with quota guard
    if (compressed.sizeKb > 900) {
      throw new Error(`Offline image is too large (${compressed.sizeKb} KB). Connect to Google Drive to upload large photos.`);
    }
    return {
      url: compressed.dataUrl,
      directUrl: '',
      viewUrl: '',
      fileId: '',
      isLocalFallback: true,
      warning: 'Stored locally on this device (connect Google Workspace to upload to Drive).',
      sizeKb: compressed.sizeKb,
      originalKb: compressed.originalKb,
    };
  }

  function safeImageUrl(url) {
    const s = String(url || '').trim();
    if (!s) return '';
    if (/^https?:\/\//i.test(s) || /^data:image\/(jpeg|png|webp|gif);base64,/i.test(s)) {
      return s;
    }
    return '';
  }

  window.LifeOS.media = {
    compressImage,
    compressAndUploadImage,
    safeImageUrl,
  };

  // --------------------------------------------------------------------------
  // JOURNAL STATE
  // --------------------------------------------------------------------------
  let activeDate = toDateStr();
  let searchQuery = '';
  let moodFilter = 'all';
  let tagFilter = 'all';
  let draftTags = [];
  let draftPhotoUrl = '';
  let draftMood = '';
  let draftEnergy = '';
  let isUploadingPhoto = false;
  let dirtyDraftDate = null; // tracks unsaved draft so background sync won't wipe typing

  function getEntryByDate(dateStr) {
    return store.getActive('JournalMeta').find((j) => j.date === dateStr) || null;
  }

  function getAllTags(entries) {
    const set = new Set();
    entries.forEach((e) => {
      safeJsonArray(e.tagsJson).forEach((t) => {
        const clean = String(t || '').trim().toLowerCase().replace(/^#/, '');
        if (clean) set.add(clean);
      });
    });
    return Array.from(set).sort();
  }

  function loadDraftFromEntry(dateStr) {
    const entry = getEntryByDate(dateStr);
    draftTags = entry ? safeJsonArray(entry.tagsJson).map((t) => String(t).trim().replace(/^#/, '')).filter(Boolean) : [];
    draftPhotoUrl = entry ? (entry.photoDriveUrl || '') : '';
    draftMood = entry && entry.mood !== '' && entry.mood !== undefined && entry.mood !== null ? Number(entry.mood) : '';
    draftEnergy = entry && entry.energy !== '' && entry.energy !== undefined && entry.energy !== null ? Number(entry.energy) : '';
    dirtyDraftDate = null;
  }

  function entryHasContent(e) {
    return Boolean(
      e && (
        e.mood || e.energy ||
        (e.wins && e.wins.trim()) ||
        (e.gratitude && e.gratitude.trim()) ||
        (e.reflection && e.reflection.trim()) ||
        (e.notes && e.notes.trim()) ||
        e.photoDriveUrl ||
        safeJsonArray(e.tagsJson).length > 0
      )
    );
  }

  // --------------------------------------------------------------------------
  // RENDER: JOURNAL VIEW
  // --------------------------------------------------------------------------
  function renderJournalView(options = {}) {
    const container = document.getElementById('view-journal');
    if (!container) return;

    // Respect cross-view jump from Calendar
    if (window.LifeOS.selectedJournalDate) {
      activeDate = window.LifeOS.selectedJournalDate;
      window.LifeOS.selectedJournalDate = null;
      loadDraftFromEntry(activeDate);
    } else if (!options.keepDraft) {
      loadDraftFromEntry(activeDate);
    }

    const entry = getEntryByDate(activeDate) || {
      id: `journal_${activeDate}`,
      date: activeDate,
      mood: '',
      energy: '',
      wins: '',
      gratitude: '',
      reflection: '',
      notes: '',
      tagsJson: '[]',
      photoDriveUrl: '',
      docId: '',
    };

    const allEntries = store.getActive('JournalMeta')
      .filter(entryHasContent)
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    const allTags = getAllTags(allEntries);
    const q = searchQuery.trim().toLowerCase();

    const filteredEntries = allEntries.filter((e) => {
      if (moodFilter !== 'all' && String(e.mood) !== String(moodFilter)) return false;
      const tags = safeJsonArray(e.tagsJson).map((t) => String(t).toLowerCase().replace(/^#/, ''));
      if (tagFilter !== 'all' && !tags.includes(tagFilter)) return false;
      if (!q) return true;
      const blob = [e.date, e.wins, e.gratitude, e.reflection, e.notes, tags.join(' ')].join(' ').toLowerCase();
      return blob.includes(q);
    });

    const dateLabel = parseLocalDate(activeDate).toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
    const monthDocName = `2027_Journal_${activeDate.slice(0, 7)}`;
    const docUrl = entry.docId ? `https://docs.google.com/document/d/${encodeURIComponent(entry.docId)}/edit` : '';
    const safePhoto = safeImageUrl(draftPhotoUrl);
    const isLocalPhoto = safePhoto.startsWith('data:image/');
    const todayStr = toDateStr();
    const isViewingPast = activeDate !== todayStr;

    container.innerHTML = `
      <div class="view-header j-view-header">
        <div class="j-header-title-row">
          <h1>Journal</h1>
          <span class="j-doc-badge tabular">${escapeHtml(monthDocName)}</span>
        </div>
        <div class="view-header-actions j-header-actions">
          ${docUrl ? `<a href="${docUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">Open Doc ↗</a>` : ''}
          <button type="button" class="btn btn-secondary btn-sm" id="jSyncDocBtn">Sync Doc Now</button>
        </div>
      </div>

      <div class="journal-layout journal-layout-v65">
        <!-- Distraction-Free Writing Column (~72%) -->
        <div class="journal-editor-shell">
          <form id="journalForm" class="j-form-v65" autocomplete="off">
            <!-- Compact 1-2 Row Top Meta Strip -->
            <div class="j-top-strip">
              <div class="j-strip-row">
                <div class="j-date-group">
                  <button type="button" class="icon-btn sm bordered" id="jPrevDayBtn" aria-label="Previous day">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m15 18-6-6 6-6"/></svg>
                  </button>
                  <input type="date" id="jDateInput" class="input j-date-input tabular" value="${escapeHtml(activeDate)}" aria-label="Journal date" />
                  <button type="button" class="icon-btn sm bordered" id="jNextDayBtn" aria-label="Next day">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 18 6-6-6-6"/></svg>
                  </button>
                  <button type="button" class="btn btn-ghost btn-sm${isViewingPast ? ' j-today-highlight' : ''}" id="jTodayBtn">Today</button>
                  <span class="j-date-pretty">${escapeHtml(dateLabel)}</span>
                </div>

                <div class="j-inline-tags">
                  <input id="jTagInput" type="text" class="input j-tag-input rtl-safe bidi-auto" dir="auto" placeholder="Add tag…" maxlength="40" aria-label="Add journal tag" />
                  <button type="button" id="jAddTagBtn" class="btn btn-secondary btn-sm">Add</button>
                </div>
              </div>

              <div class="j-strip-row j-ratings-row">
                <div class="j-seg-group">
                  <span class="j-seg-label">Mood</span>
                  <div class="j-seg-pills" id="jMoodPicker" role="group" aria-label="Mood 1 to 5">
                    ${MOODS.map((m) => `
                      <button type="button" class="j-seg-btn${Number(draftMood) === m.value ? ' selected' : ''}" data-j-mood="${m.value}" title="${m.label}" aria-label="${m.label} (${m.value}/5)" aria-pressed="${Number(draftMood) === m.value ? 'true' : 'false'}">
                        ${m.icon}
                        <span class="tabular">${m.value}</span>
                      </button>
                    `).join('')}
                  </div>
                </div>

                <div class="j-seg-group">
                  <span class="j-seg-label">Energy</span>
                  <div class="j-seg-pills" id="jEnergyPicker" role="group" aria-label="Energy 1 to 5">
                    ${ENERGIES.map((en) => `
                      <button type="button" class="j-seg-btn${Number(draftEnergy) === en.value ? ' selected' : ''}" data-j-energy="${en.value}" title="${en.label}" aria-label="${en.label} (${en.value}/5)" aria-pressed="${Number(draftEnergy) === en.value ? 'true' : 'false'}">
                        ${en.icon}
                        <span class="tabular">${en.value}</span>
                      </button>
                    `).join('')}
                  </div>
                </div>
              </div>

              <div id="jTagsList" class="tag-chips j-tags-strip"></div>
            </div>

            <!-- Hairline-Separated Auto-Growing Writing Sections -->
            <div class="j-writing-sheet">
              <div class="j-section">
                <label for="jWins" class="j-section-label">Top Wins</label>
                <textarea id="jWins" class="j-bare-textarea rtl-safe bidi-auto" dir="auto" rows="2" placeholder="What went well today? What moved the needle?">${escapeHtml(entry.wins || '')}</textarea>
              </div>

              <div class="j-section">
                <label for="jGratitude" class="j-section-label">Gratitude</label>
                <textarea id="jGratitude" class="j-bare-textarea rtl-safe bidi-auto" dir="auto" rows="2" placeholder="Three things you're grateful for right now…">${escapeHtml(entry.gratitude || '')}</textarea>
              </div>

              <div class="j-section">
                <label for="jReflection" class="j-section-label">Reflection &amp; Lessons</label>
                <textarea id="jReflection" class="j-bare-textarea rtl-safe bidi-auto" dir="auto" rows="2" placeholder="What challenged you? What will you do differently tomorrow?">${escapeHtml(entry.reflection || '')}</textarea>
              </div>

              <div class="j-section j-section-last">
                <label for="jNotes" class="j-section-label">Free Notes</label>
                <textarea id="jNotes" class="j-bare-textarea j-bare-main rtl-safe bidi-auto" dir="auto" rows="4" placeholder="Write freely — brain dump, ideas, quotes, or memories…">${escapeHtml(entry.notes || '')}</textarea>
              </div>
            </div>

            <!-- Single Slim Bottom Action Bar: Photo + Delete + Save -->
            <div class="j-action-bar">
              <div class="j-action-left">
                ${safePhoto ? `
                  <div class="j-photo-chip">
                    <img src="${escapeHtml(safePhoto)}" alt="Journal photo for ${escapeHtml(activeDate)}" loading="lazy" class="j-photo-thumb" />
                    <span class="j-photo-meta">${isLocalPhoto ? 'Offline copy' : 'Saved to Drive'}</span>
                    <button type="button" class="j-photo-rm" id="jRemovePhotoBtn" aria-label="Remove photo">Remove</button>
                  </div>
                ` : `
                  <label class="btn btn-secondary btn-sm j-upload-btn" for="jPhotoFile">
                    ${CAMERA_ICON}
                    <span>${isUploadingPhoto ? 'Uploading…' : 'Upload photo'}</span>
                    <input id="jPhotoFile" type="file" accept="image/*" class="sr-only" ${isUploadingPhoto ? 'disabled' : ''} />
                  </label>
                `}
                <span id="jPhotoStatus" class="j-photo-status rtl-safe bidi-auto" dir="auto"></span>
              </div>

              <div class="j-action-right">
                ${entryHasContent(entry) ? `<button type="button" class="btn btn-ghost btn-sm j-delete-btn" id="jDeleteBtn">Delete</button>` : ''}
                <button type="submit" class="btn btn-primary btn-sm" id="jSaveBtn" ${isUploadingPhoto ? 'disabled' : ''}>Save Journal Entry</button>
              </div>
            </div>
          </form>
        </div>

        <!-- Compact Past Entries Rail (~28%) -->
        <aside class="card journal-history-card j-history-rail" aria-label="Past journal entries">
          <div class="j-rail-head">
            <div>
              <h2 class="card-title">Past Entries</h2>
              <p class="card-subtitle tabular">${allEntries.length} saved</p>
            </div>
            ${isViewingPast ? `<button type="button" class="btn btn-secondary btn-sm" id="jRailJumpTodayBtn">Jump to Today</button>` : ''}
          </div>

          <div class="journal-search-controls j-rail-filters">
            <input id="jSearchInput" type="search" class="input j-search-input rtl-safe bidi-auto" dir="auto" placeholder="Search entries…" value="${escapeHtml(searchQuery)}" />
            <div class="j-filter-row">
              <select id="jMoodFilter" class="select select-compact" aria-label="Filter by mood">
                <option value="all"${moodFilter === 'all' ? ' selected' : ''}>All moods</option>
                ${MOODS.map((m) => `<option value="${m.value}"${String(moodFilter) === String(m.value) ? ' selected' : ''}>${m.label} (${m.value}/5)</option>`).join('')}
              </select>
              <select id="jTagFilter" class="select select-compact" aria-label="Filter by tag">
                <option value="all"${tagFilter === 'all' ? ' selected' : ''}>All tags</option>
                ${allTags.map((t) => `<option value="${escapeHtml(t)}" dir="auto" class="rtl-safe bidi-auto"${tagFilter === t ? ' selected' : ''}>#${escapeHtml(t)}</option>`).join('')}
              </select>
            </div>
          </div>

          <div class="journal-entries-list j-rail-list" id="jEntriesList">
            ${filteredEntries.length > 0
              ? filteredEntries.map((e) => {
                const moodVal = Number(e.mood) || 0;
                const moodCls = moodVal >= 4 ? 'good' : (moodVal === 3 ? 'mid' : (moodVal >= 1 ? 'low' : 'none'));
                const energyObj = ENERGIES.find((en) => Number(en.value) === Number(e.energy));
                const preview = (e.wins || e.reflection || e.gratitude || e.notes || '').trim().slice(0, 92);
                const tags = safeJsonArray(e.tagsJson).slice(0, 2);
                return `
                  <button type="button" class="j-entry-item j-rail-item rtl-safe bidi-auto${e.date === activeDate ? ' active' : ''}" dir="auto" data-open-jdate="${escapeHtml(e.date)}">
                    <div class="j-entry-top" dir="ltr">
                      <span class="j-rail-date-wrap">
                        <span class="j-mood-dot mood-${moodCls}" title="${moodVal ? `Mood ${moodVal}/5` : 'No mood logged'}" aria-hidden="true"></span>
                        <span class="j-entry-date tabular">${escapeHtml(e.date)}</span>
                      </span>
                      <span class="j-entry-badges">
                        ${e.photoDriveUrl ? `<span title="Has photo" aria-label="Has photo">${CAMERA_ICON}</span>` : ''}
                        ${energyObj ? `<span class="j-rail-energy tabular" title="Energy ${energyObj.value}/5">E${energyObj.value}</span>` : ''}
                      </span>
                    </div>
                    ${preview ? `<div class="j-entry-preview j-rail-preview rtl-safe bidi-auto" dir="auto">${escapeHtml(preview)}${preview.length >= 92 ? '…' : ''}</div>` : ''}
                    ${tags.length > 0 ? `<div class="j-entry-tags">${tags.map((t) => `<span class="chip chip-compact rtl-safe bidi-auto" dir="auto">#${escapeHtml(String(t).replace(/^#/, ''))}</span>`).join('')}</div>` : ''}
                  </button>
                `;
              }).join('')
              : `<div class="empty-state" style="padding:20px 10px;">
                  <h3>${allEntries.length === 0 ? 'No entries yet' : 'No matches'}</h3>
                  <p>${allEntries.length === 0 ? 'Write your first entry to start your monthly Google Doc.' : 'Clear filters to view entries.'}</p>
                </div>`}
          </div>
        </aside>
      </div>
    `;

    renderJournalTags(container);
    bindJournalEvents(container, entry);
  }

  function renderJournalTags(container) {
    const list = container.querySelector('#jTagsList');
    if (!list) return;
    list.innerHTML = draftTags.map((t, idx) => `
      <span class="chip tag-chip rtl-safe" dir="auto">
        <span dir="auto" class="rtl-safe">#${escapeHtml(t)}</span>
        <button type="button" data-rm-jtag="${idx}" aria-label="Remove tag ${escapeHtml(t)}" style="margin-inline-start:3px;font-weight:700;opacity:0.7;">×</button>
      </span>
    `).join('');
    list.querySelectorAll('[data-rm-jtag]').forEach((btn) => {
      btn.addEventListener('click', () => {
        draftTags.splice(Number(btn.dataset.rmJtag), 1);
        dirtyDraftDate = activeDate;
        renderJournalTags(container);
      });
    });
  }

  function bindJournalEvents(container, entry) {
    const markDraft = () => { dirtyDraftDate = activeDate; };
    const autoGrow = (el) => {
      if (!el) return;
      el.style.height = 'auto';
      el.style.height = `${Math.max(76, el.scrollHeight)}px`;
    };
    ['#jWins', '#jGratitude', '#jReflection', '#jNotes'].forEach((sel) => {
      const el = container.querySelector(sel);
      if (!el) return;
      autoGrow(el);
      el.addEventListener('input', () => {
        autoGrow(el);
        markDraft();
      });
    });

    // Date navigation
    const jumpToDate = (ds) => {
      if (!ds) return;
      activeDate = ds;
      loadDraftFromEntry(activeDate);
      renderJournalView({ keepDraft: true });
    };
    container.querySelector('#jDateInput')?.addEventListener('change', (e) => jumpToDate(e.target.value));
    container.querySelector('#jPrevDayBtn')?.addEventListener('click', () => jumpToDate(addDays(activeDate, -1)));
    container.querySelector('#jNextDayBtn')?.addEventListener('click', () => jumpToDate(addDays(activeDate, 1)));
    container.querySelector('#jTodayBtn')?.addEventListener('click', () => jumpToDate(toDateStr()));
    container.querySelector('#jRailJumpTodayBtn')?.addEventListener('click', () => jumpToDate(toDateStr()));

    // Mood / Energy selectors
    container.querySelectorAll('[data-j-mood]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = Number(btn.dataset.jMood);
        draftMood = draftMood === val ? '' : val;
        markDraft();
        container.querySelectorAll('[data-j-mood]').forEach((b) => {
          const on = Number(b.dataset.jMood) === draftMood;
          b.classList.toggle('selected', on);
          b.setAttribute('aria-pressed', String(on));
        });
      });
    });
    container.querySelectorAll('[data-j-energy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = Number(btn.dataset.jEnergy);
        draftEnergy = draftEnergy === val ? '' : val;
        markDraft();
        container.querySelectorAll('[data-j-energy]').forEach((b) => {
          const on = Number(b.dataset.jEnergy) === draftEnergy;
          b.classList.toggle('selected', on);
          b.setAttribute('aria-pressed', String(on));
        });
      });
    });

    // Tag editor
    const addTag = () => {
      const input = container.querySelector('#jTagInput');
      const raw = input.value.trim().toLowerCase().replace(/^#/, '');
      if (!raw) return;
      raw.split(/[,\s]+/).forEach((part) => {
        const clean = part.replace(/[^a-z0-9_-]/g, '').slice(0, 32);
        if (clean && !draftTags.includes(clean)) draftTags.push(clean);
      });
      input.value = '';
      markDraft();
      renderJournalTags(container);
    };
    container.querySelector('#jAddTagBtn')?.addEventListener('click', addTag);
    container.querySelector('#jTagInput')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ',') {
        e.preventDefault();
        addTag();
      }
    });

    // Photo Upload (client-side compressed -> Drive)
    container.querySelector('#jPhotoFile')?.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const statusEl = container.querySelector('#jPhotoStatus');
      isUploadingPhoto = true;
      if (statusEl) statusEl.textContent = 'Compressing image (max 1200px JPEG)…';
      try {
        const res = await compressAndUploadImage(file, 'journal');
        draftPhotoUrl = res.url;
        markDraft();
        const msg = `Compressed ${res.originalKb} KB → ${res.sizeKb} KB` + (res.isLocalFallback ? ' (saved locally)' : ' • Uploaded to Drive');
        ui.toast(res.warning ? msg : `Photo uploaded (${res.sizeKb} KB)`, res.isLocalFallback ? 'default' : 'success');
        isUploadingPhoto = false;
        // Preserve typed textarea drafts across preview re-render
        const snap = readFormDraft(container);
        renderJournalView({ keepDraft: true });
        applyFormDraft(container, snap, draftMood, draftEnergy);
      } catch (err) {
        isUploadingPhoto = false;
        if (statusEl) statusEl.textContent = err.message;
        ui.toast(`Photo upload failed: ${err.message}`, 'error');
      }
    });

    container.querySelector('#jRemovePhotoBtn')?.addEventListener('click', () => {
      draftPhotoUrl = '';
      markDraft();
      const snap = readFormDraft(container);
      renderJournalView({ keepDraft: true });
      applyFormDraft(container, snap, draftMood, draftEnergy);
    });

    // Save entry
    container.querySelector('#journalForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      // Capture any typed tag not yet added
      const pendingTag = container.querySelector('#jTagInput')?.value.trim();
      if (pendingTag) addTag();

      const existing = getEntryByDate(activeDate);
      const record = {
        id: existing ? existing.id : `journal_${activeDate}`,
        date: activeDate,
        mood: draftMood,
        energy: draftEnergy,
        wins: container.querySelector('#jWins').value.trim(),
        gratitude: container.querySelector('#jGratitude').value.trim(),
        reflection: container.querySelector('#jReflection').value.trim(),
        notes: container.querySelector('#jNotes').value.trim(),
        tagsJson: JSON.stringify(draftTags),
        photoDriveUrl: draftPhotoUrl,
        docId: existing ? (existing.docId || '') : '',
        deleted: false,
      };
      dirtyDraftDate = null;
      store.upsertRecord('JournalMeta', record);
      ui.toast('Journal entry saved & queued for Google Docs sync', 'success');
    });

    // Delete entry
    container.querySelector('#jDeleteBtn')?.addEventListener('click', () => {
      const existing = getEntryByDate(activeDate);
      if (!existing) return;
      const deletedDate = activeDate;
      dirtyDraftDate = null;
      store.softDeleteWithUndo('JournalMeta', existing.id, `Journal entry for ${deletedDate} deleted`, {
        onDelete: () => loadDraftFromEntry(activeDate),
        onRestore: () => {
          if (activeDate === deletedDate) {
            loadDraftFromEntry(deletedDate);
            renderJournalView({ keepDraft: true });
          }
        },
      });
    });

    // Manual Doc Sync
    container.querySelector('#jSyncDocBtn')?.addEventListener('click', async () => {
      if (!window.LifeOS.isConfigured()) {
        ui.openSettingsModal();
        return;
      }
      if (!navigator.onLine) {
        ui.toast('You are offline — connect to sync Google Docs.');
        return;
      }
      try {
        await sync.syncNow({ silent: true });
        const res = await sync.apiPost({ action: 'syncJournalDoc', date: activeDate });
        if (res.docId) {
          const existing = getEntryByDate(activeDate);
          if (existing) {
            store.upsertRecord('JournalMeta', { id: existing.id, docId: res.docId }, { skipDirty: true, skipSync: true, preserveTimestamp: true });
          }
        }
        ui.toast(`Synced ${activeDate} to monthly Google Doc`, 'success');
      } catch (err) {
        ui.toast(`Doc sync error: ${err.message}`, 'error');
      }
    });

    // Search & filter controls
    let searchDebounce = null;
    container.querySelector('#jSearchInput')?.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      clearTimeout(searchDebounce);
      searchDebounce = setTimeout(() => {
        const snap = readFormDraft(container);
        renderJournalView({ keepDraft: true });
        applyFormDraft(container, snap, draftMood, draftEnergy);
        const inp = container.querySelector('#jSearchInput');
        if (inp) {
          inp.focus();
          try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch {}
        }
      }, 180);
    });

    container.querySelector('#jMoodFilter')?.addEventListener('change', (e) => {
      moodFilter = e.target.value;
      const snap = readFormDraft(container);
      renderJournalView({ keepDraft: true });
      applyFormDraft(container, snap, draftMood, draftEnergy);
    });

    container.querySelector('#jTagFilter')?.addEventListener('change', (e) => {
      tagFilter = e.target.value;
      const snap = readFormDraft(container);
      renderJournalView({ keepDraft: true });
      applyFormDraft(container, snap, draftMood, draftEnergy);
    });

    container.querySelectorAll('[data-open-jdate]').forEach((btn) => {
      btn.addEventListener('click', () => jumpToDate(btn.dataset.openJdate));
    });
  }

  function readFormDraft(container) {
    return {
      wins: container.querySelector('#jWins')?.value ?? '',
      gratitude: container.querySelector('#jGratitude')?.value ?? '',
      reflection: container.querySelector('#jReflection')?.value ?? '',
      notes: container.querySelector('#jNotes')?.value ?? '',
    };
  }

  function applyFormDraft(container, snap, mood, energy) {
    if (container.querySelector('#jWins')) container.querySelector('#jWins').value = snap.wins;
    if (container.querySelector('#jGratitude')) container.querySelector('#jGratitude').value = snap.gratitude;
    if (container.querySelector('#jReflection')) container.querySelector('#jReflection').value = snap.reflection;
    if (container.querySelector('#jNotes')) container.querySelector('#jNotes').value = snap.notes;
    container.querySelectorAll('[data-j-mood]').forEach((b) => b.classList.toggle('selected', Number(b.dataset.jMood) === mood));
    container.querySelectorAll('[data-j-energy]').forEach((b) => b.classList.toggle('selected', Number(b.dataset.jEnergy) === energy));
  }

  let lastRenderedDate = null;

  // Register renderer — wrap to avoid clobbering unsaved draft during background sync
  ui.registerViewRenderer('journal', () => {
    const container = document.getElementById('view-journal');
    const hasPendingJump = Boolean(window.LifeOS.selectedJournalDate);
    const isTypingInJournal = container && container.contains(document.activeElement)
      && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName);

    if (!hasPendingJump && lastRenderedDate === activeDate && (isTypingInJournal || dirtyDraftDate === activeDate)) {
      return;
    }
    lastRenderedDate = window.LifeOS.selectedJournalDate || activeDate;
    renderJournalView({ keepDraft: !hasPendingJump && dirtyDraftDate === activeDate });
  });
})();
