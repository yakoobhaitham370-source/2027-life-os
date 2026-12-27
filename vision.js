/**
 * ============================================================================
 * 2027 Life OS — Dual-Mode Vision Board (Phase 4)
 * - Mode 1: Masonry Grid (Pinterest-style, filterable by 8 Mandala pillars)
 * - Mode 2: Freeform Canvas (pointer drag-and-drop, resize, z-index layering)
 * - Supports direct image upload (compressed -> Google Drive) & external URL
 * ============================================================================
 */
(() => {
  'use strict';

  const { store, ui, utils } = window.LifeOS;
  const { escapeHtml, safeColor, uid, toDateStr, formatFriendlyDate } = utils;

  let boardMode = 'masonry'; // 'masonry' | 'canvas'
  let pillarFilter = 'all'; // 'all' | 0..7
  let canvasDragActive = false;

  const MIN_W = 190;
  const MAX_W = 540;
  const MIN_H = 190;
  const MAX_H = 620;

  function getPillars() {
    return window.LifeOS.getState().Mandala
      .filter((c) => c.type === 'pillar')
      .sort((a, b) => Number(a.pillarIndex) - Number(b.pillarIndex));
  }

  function getPillarByIndex(idx) {
    return getPillars().find((p) => Number(p.pillarIndex) === Number(idx)) || null;
  }

  function safeImg(url) {
    return window.LifeOS.media ? window.LifeOS.media.safeImageUrl(url) : '';
  }

  function getFilteredCards() {
    const all = store.getActive('VisionBoard');
    return all.filter((c) => pillarFilter === 'all' || String(c.pillarIndex) === String(pillarFilter));
  }

  function nextZIndex() {
    const all = store.getActive('VisionBoard');
    return all.reduce((max, c) => Math.max(max, Number(c.zIndex) || 1), 0) + 1;
  }

  function minZIndex() {
    const all = store.getActive('VisionBoard');
    return all.reduce((min, c) => Math.min(min, Number(c.zIndex) || 1), 1) - 1;
  }

  function getDefaultCanvasPosition(count) {
    const col = count % 3;
    const row = Math.floor(count / 3);
    return {
      x: 24 + col * 280,
      y: 24 + row * 310,
      width: 256,
      height: 290,
      zIndex: count + 1,
    };
  }

  // --------------------------------------------------------------------------
  // RENDER: VISION BOARD VIEW
  // --------------------------------------------------------------------------
  function renderVisionView() {
    if (canvasDragActive) return;
    const container = document.getElementById('view-vision');
    if (!container) return;

    const pillars = getPillars();
    const cards = getFilteredCards();

    container.innerHTML = `
      <div class="view-header">
        <div>
          <h1>Vision Board</h1>
          <p class="view-header-sub">Visual anchors for 2027 across your 8 life pillars</p>
        </div>
      </div>

      <!-- Pillar Filter Strip -->
      <div class="vb-filter-strip">
        <button type="button" class="vb-pill-btn${pillarFilter === 'all' ? ' active' : ''}" data-vb-pillar="all">All Pillars</button>
        ${pillars.map((p) => {
          const color = safeColor(p.color, '#0f766e');
          const active = String(pillarFilter) === String(p.pillarIndex);
          return `
            <button type="button" class="vb-pill-btn${active ? ' active' : ''}" data-vb-pillar="${p.pillarIndex}" style="--p-color:${escapeHtml(color)}">
              <span class="chip-dot" style="background:${escapeHtml(color)}"></span>
              <span class="rtl-safe bidi-auto" dir="auto">${escapeHtml(p.title)}</span>
            </button>
          `;
        }).join('')}
      </div>

      <!-- Floating Mode & Action Toolbar -->
      <div class="vb-floating-bar-wrap">
        <div class="vb-floating-bar" role="toolbar" aria-label="Vision board controls">
          <div class="segmented" role="tablist" aria-label="Vision board mode">
            <button type="button" class="seg-btn${boardMode === 'masonry' ? ' active' : ''}" data-vb-mode="masonry">Masonry Grid</button>
            <button type="button" class="seg-btn${boardMode === 'canvas' ? ' active' : ''}" data-vb-mode="canvas">Freeform Canvas</button>
          </div>
          <div class="vb-floating-actions">
            ${boardMode === 'canvas' && cards.length > 1 ? `<button type="button" class="btn btn-secondary btn-sm" id="vbAutoArrangeBtn">Auto-Arrange</button>` : ''}
            <button type="button" class="btn btn-primary btn-sm" id="vbAddCardBtn">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 5v14M5 12h14"/></svg>
              Add Vision
            </button>
          </div>
        </div>
      </div>

      ${cards.length === 0
        ? `<div class="card empty-state" style="padding:52px 24px;">
            <div class="empty-state-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>
            </div>
            <h3>${pillarFilter === 'all' ? 'Your 2027 vision board is empty' : 'No cards in this pillar yet'}</h3>
            <p>Upload compressed photos to Google Drive or paste image URLs with affirmations and target dates.</p>
            <button type="button" class="btn btn-primary" id="vbEmptyAddBtn">Add First Vision Card</button>
          </div>`
        : (boardMode === 'masonry' ? renderMasonryHtml(cards) : renderCanvasHtml(cards))}
    `;

    bindVisionEvents(container);
  }

  function renderMasonryHtml(cards) {
    const sorted = cards.slice().sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    return `
      <div class="vb-masonry">
        ${sorted.map((c) => {
          const p = getPillarByIndex(c.pillarIndex);
          const color = safeColor(p && p.color, '#6366F1');
          const img = safeImg(c.imageUrl);
          return `
            <article class="card vb-card" style="--vb-color:${escapeHtml(color)}">
              ${img ? `
                <div class="vb-card-media">
                  <img src="${escapeHtml(img)}" alt="${escapeHtml(c.title || 'Vision card')}" loading="lazy" data-vb-img-fallback />
                </div>
              ` : ''}
              <div class="vb-card-body">
                <div class="vb-card-top">
                  ${p ? `<span class="chip" style="border:none;background:${window.LifeOS.mandala ? window.LifeOS.mandala.hexToRgba(color, 0.16) : 'var(--accent-soft)'};color:${escapeHtml(color)}">${escapeHtml(p.title)}</span>` : '<span></span>'}
                  <button type="button" class="icon-btn sm" data-vb-edit="${escapeHtml(c.id)}" aria-label="Edit vision card">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>
                  </button>
                </div>
                ${c.title ? `<h3 class="vb-card-title rtl-safe" dir="auto">${escapeHtml(c.title)}</h3>` : ''}
                ${c.affirmation ? `<p class="vb-card-affirmation rtl-safe" dir="auto">“${escapeHtml(c.affirmation)}”</p>` : ''}
                ${c.targetDate ? `<div class="vb-card-date tabular">Target: ${escapeHtml(formatFriendlyDate(c.targetDate))}</div>` : ''}
              </div>
            </article>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderCanvasHtml(cards) {
    // Compute canvas height so dragged cards always fit comfortably
    let maxBottom = 680;
    cards.forEach((c) => {
      const bottom = (Number(c.y) || 24) + (Number(c.height) || 290) + 120;
      if (bottom > maxBottom) maxBottom = bottom;
    });

    const sorted = cards.slice().sort((a, b) => (Number(a.zIndex) || 1) - (Number(b.zIndex) || 1));

    return `
      <div class="vb-canvas-hint">
        Drag any card by its header bar to arrange freely • Drag the bottom-right corner to resize • Positions sync to Google Sheets
      </div>
      <div class="vb-canvas-scroll">
        <div class="vb-canvas" id="vbCanvas" style="height:${maxBottom}px;">
          ${sorted.map((c, idx) => {
            const p = getPillarByIndex(c.pillarIndex);
            const color = safeColor(p && p.color, '#0f766e');
            const img = safeImg(c.imageUrl);
            const def = getDefaultCanvasPosition(idx);
            const x = c.x !== '' && c.x !== undefined ? Number(c.x) : def.x;
            const y = c.y !== '' && c.y !== undefined ? Number(c.y) : def.y;
            const w = c.width !== '' && c.width !== undefined ? Math.max(MIN_W, Number(c.width)) : def.width;
            const h = c.height !== '' && c.height !== undefined ? Math.max(MIN_H, Number(c.height)) : def.height;
            const z = Number(c.zIndex) || (idx + 1);

            return `
              <div class="vb-canvas-card" data-canvas-id="${escapeHtml(c.id)}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;z-index:${z};--vb-color:${escapeHtml(color)};">
                <div class="vb-drag-handle" data-drag-handle="${escapeHtml(c.id)}">
                  <span class="vb-drag-title rtl-safe" dir="auto">${p ? `<span class="chip-dot" style="background:${escapeHtml(color)}"></span>` : ''}${escapeHtml(c.title || (p ? p.title : 'Vision'))}</span>
                  <div class="vb-canvas-tools">
                    <button type="button" class="vb-tool-btn" data-vb-front="${escapeHtml(c.id)}" title="Bring to front" aria-label="Bring to front">↑</button>
                    <button type="button" class="vb-tool-btn" data-vb-back="${escapeHtml(c.id)}" title="Send to back" aria-label="Send to back">↓</button>
                    <button type="button" class="vb-tool-btn" data-vb-edit="${escapeHtml(c.id)}" title="Edit" aria-label="Edit card">${(ui.icons && ui.icons.edit) || ''}</button>
                  </div>
                </div>
                <div class="vb-canvas-content">
                  ${img ? `<img src="${escapeHtml(img)}" alt="${escapeHtml(c.title || 'Vision')}" draggable="false" data-vb-img-fallback />` : ''}
                  ${(c.affirmation || c.targetDate) ? `
                    <div class="vb-canvas-caption">
                      ${c.affirmation ? `<p class="rtl-safe" dir="auto">“${escapeHtml(c.affirmation)}”</p>` : ''}
                      ${c.targetDate ? `<span class="tabular">${escapeHtml(formatFriendlyDate(c.targetDate))}</span>` : ''}
                    </div>
                  ` : ''}
                </div>
                <div class="vb-resize-handle" data-resize-handle="${escapeHtml(c.id)}" title="Resize" aria-label="Resize card"></div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  function bindVisionEvents(container) {
    container.querySelectorAll('[data-vb-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        boardMode = btn.dataset.vbMode;
        renderVisionView();
      });
    });

    container.querySelectorAll('[data-vb-pillar]').forEach((btn) => {
      btn.addEventListener('click', () => {
        pillarFilter = btn.dataset.vbPillar;
        renderVisionView();
      });
    });

    container.querySelector('#vbAddCardBtn')?.addEventListener('click', () => openVisionModal());
    container.querySelector('#vbEmptyAddBtn')?.addEventListener('click', () => openVisionModal(null, { pillarIndex: pillarFilter === 'all' ? 0 : Number(pillarFilter) }));

    container.querySelector('#vbAutoArrangeBtn')?.addEventListener('click', () => {
      const cards = getFilteredCards();
      cards.forEach((c, idx) => {
        const pos = getDefaultCanvasPosition(idx);
        store.upsertRecord('VisionBoard', {
          id: c.id,
          x: pos.x,
          y: pos.y,
          width: pos.width,
          height: pos.height,
          zIndex: idx + 1,
        });
      });
      ui.toast('Canvas cards auto-arranged', 'success');
    });

    container.querySelectorAll('[data-vb-edit]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openVisionModal(btn.dataset.vbEdit);
      });
    });

    container.querySelectorAll('[data-vb-front]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        store.upsertRecord('VisionBoard', { id: btn.dataset.vbFront, zIndex: nextZIndex() });
      });
    });

    container.querySelectorAll('[data-vb-back]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        store.upsertRecord('VisionBoard', { id: btn.dataset.vbBack, zIndex: Math.max(1, minZIndex()) });
      });
    });

    // Graceful broken image handler (never shows ugly broken-image icon)
    container.querySelectorAll('[data-vb-img-fallback]').forEach((img) => {
      img.addEventListener('error', () => {
        img.classList.add('vb-img-broken');
        img.removeAttribute('src');
        img.alt = 'Image unavailable';
      }, { once: true });
    });

    // Canvas drag & resize (Pointer Events -> works on mouse, trackpad & touch!)
    if (boardMode === 'canvas') {
      bindCanvasInteractions(container);
    }
  }

  function bindCanvasInteractions(container) {
    const canvas = container.querySelector('#vbCanvas');
    if (!canvas) return;

    container.querySelectorAll('[data-drag-handle]').forEach((handle) => {
      handle.addEventListener('pointerdown', (e) => {
        if (e.target.closest('button')) return;
        const id = handle.dataset.dragHandle;
        const cardEl = canvas.querySelector(`[data-canvas-id="${CSS.escape(id)}"]`);
        if (!cardEl) return;

        e.preventDefault();
        canvasDragActive = true;
        handle.setPointerCapture(e.pointerId);

        const startX = e.clientX;
        const startY = e.clientY;
        const origLeft = parseFloat(cardEl.style.left) || 0;
        const origTop = parseFloat(cardEl.style.top) || 0;
        const z = nextZIndex();
        cardEl.style.zIndex = String(z);
        cardEl.classList.add('dragging');

        const onMove = (ev) => {
          const dx = ev.clientX - startX;
          const dy = ev.clientY - startY;
          const nextLeft = Math.max(0, Math.round(origLeft + dx));
          const nextTop = Math.max(0, Math.round(origTop + dy));
          cardEl.style.left = `${nextLeft}px`;
          cardEl.style.top = `${nextTop}px`;
        };

        const onUp = () => {
          handle.removeEventListener('pointermove', onMove);
          handle.removeEventListener('pointerup', onUp);
          handle.removeEventListener('pointercancel', onUp);
          cardEl.classList.remove('dragging');
          canvasDragActive = false;

          const x = Math.max(0, Math.round(parseFloat(cardEl.style.left) || 0));
          const y = Math.max(0, Math.round(parseFloat(cardEl.style.top) || 0));
          store.upsertRecord('VisionBoard', { id, x, y, zIndex: z });
        };

        handle.addEventListener('pointermove', onMove);
        handle.addEventListener('pointerup', onUp);
        handle.addEventListener('pointercancel', onUp);
      });
    });

    container.querySelectorAll('[data-resize-handle]').forEach((handle) => {
      handle.addEventListener('pointerdown', (e) => {
        const id = handle.dataset.resizeHandle;
        const cardEl = canvas.querySelector(`[data-canvas-id="${CSS.escape(id)}"]`);
        if (!cardEl) return;

        e.preventDefault();
        e.stopPropagation();
        canvasDragActive = true;
        handle.setPointerCapture(e.pointerId);

        const startX = e.clientX;
        const startY = e.clientY;
        const origW = parseFloat(cardEl.style.width) || 256;
        const origH = parseFloat(cardEl.style.height) || 290;
        cardEl.classList.add('dragging');

        const onMove = (ev) => {
          const nextW = Math.min(MAX_W, Math.max(MIN_W, Math.round(origW + (ev.clientX - startX))));
          const nextH = Math.min(MAX_H, Math.max(MIN_H, Math.round(origH + (ev.clientY - startY))));
          cardEl.style.width = `${nextW}px`;
          cardEl.style.height = `${nextH}px`;
        };

        const onUp = () => {
          handle.removeEventListener('pointermove', onMove);
          handle.removeEventListener('pointerup', onUp);
          handle.removeEventListener('pointercancel', onUp);
          cardEl.classList.remove('dragging');
          canvasDragActive = false;

          const width = Math.round(parseFloat(cardEl.style.width) || 256);
          const height = Math.round(parseFloat(cardEl.style.height) || 290);
          store.upsertRecord('VisionBoard', { id, width, height });
        };

        handle.addEventListener('pointermove', onMove);
        handle.addEventListener('pointerup', onUp);
        handle.addEventListener('pointercancel', onUp);
      });
    });
  }

  // --------------------------------------------------------------------------
  // ADD / EDIT VISION CARD MODAL (Upload to Drive OR External URL)
  // --------------------------------------------------------------------------
  let modalImgSourceMode = 'upload'; // 'upload' | 'url'
  let modalUploadedUrl = '';

  function ensureVisionModal() {
    let modal = document.getElementById('visionModal');
    if (modal) return modal;

    modal = document.createElement('div');
    modal.id = 'visionModal';
    modal.className = 'modal-backdrop hidden';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.innerHTML = `
      <div class="modal">
        <div class="modal-header">
          <h2 id="visionModalTitle">Add Vision Card</h2>
          <button type="button" class="icon-btn sm" id="closeVisionModalBtn" aria-label="Close vision modal">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </div>
        <form id="visionForm" class="modal-body" autocomplete="off">
          <input type="hidden" id="vbId" />

          <div class="field-row">
            <div class="field">
              <label for="vbPillar">Life Pillar</label>
              <select id="vbPillar" class="select"></select>
            </div>
            <div class="field">
              <label for="vbTargetDate">Target Date (Optional)</label>
              <input id="vbTargetDate" type="date" class="input" />
            </div>
          </div>

          <div class="field">
            <label for="vbTitle">Title</label>
            <input id="vbTitle" type="text" class="input" placeholder="e.g. Peaceful mornings in my studio" maxlength="120" />
          </div>

          <div class="field">
            <label for="vbAffirmation">Affirmation / Why It Matters</label>
            <textarea id="vbAffirmation" class="textarea" rows="2" placeholder="I wake up rested, energized, and deeply focused." maxlength="280"></textarea>
          </div>

          <div class="field">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;">
              <label style="margin:0;">Image</label>
              <div class="segmented" style="padding:2px;">
                <button type="button" class="seg-btn active" data-vb-src="upload" style="min-height:30px;padding:0 10px;font-size:11.5px;">Upload File</button>
                <button type="button" class="seg-btn" data-vb-src="url" style="min-height:30px;padding:0 10px;font-size:11.5px;">External URL</button>
              </div>
            </div>

            <div id="vbUploadPane">
              <label class="upload-dropzone" for="vbPhotoFile">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>
                <span id="vbUploadLabel">Choose image (compressed to 1200px JPEG → Drive)</span>
                <input id="vbPhotoFile" type="file" accept="image/*" class="sr-only" />
              </label>
            </div>

            <div id="vbUrlPane" class="hidden">
              <input id="vbImageUrl" type="url" class="input" placeholder="https://images.unsplash.com/..." />
            </div>

            <div id="vbPreviewBox" class="vb-modal-preview hidden">
              <img id="vbPreviewImg" src="" alt="Preview" />
              <button type="button" class="btn btn-ghost btn-sm" id="vbClearImgBtn">Clear image</button>
            </div>
            <span id="vbUploadStatus" class="field-hint"></span>
          </div>
        </form>
        <div class="modal-footer">
          <button type="button" id="deleteVisionBtn" class="btn btn-danger hidden">Delete</button>
          <div class="modal-footer-right">
            <button type="button" class="btn btn-ghost" id="cancelVisionModalBtn">Cancel</button>
            <button type="submit" form="visionForm" class="btn btn-primary" id="saveVisionBtn">Save Card</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const close = () => modal.classList.add('hidden');
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
    modal.querySelector('#closeVisionModalBtn').addEventListener('click', close);
    modal.querySelector('#cancelVisionModalBtn').addEventListener('click', close);

    const updatePreview = (url) => {
      const box = modal.querySelector('#vbPreviewBox');
      const img = modal.querySelector('#vbPreviewImg');
      const valid = safeImg(url);
      if (valid) {
        img.src = valid;
        box.classList.remove('hidden');
      } else {
        img.removeAttribute('src');
        box.classList.add('hidden');
      }
    };

    const setSrcMode = (nextMode) => {
      modalImgSourceMode = nextMode;
      modal.querySelectorAll('[data-vb-src]').forEach((b) => b.classList.toggle('active', b.dataset.vbSrc === nextMode));
      modal.querySelector('#vbUploadPane').classList.toggle('hidden', nextMode !== 'upload');
      modal.querySelector('#vbUrlPane').classList.toggle('hidden', nextMode !== 'url');
    };

    modal.querySelectorAll('[data-vb-src]').forEach((btn) => {
      btn.addEventListener('click', () => setSrcMode(btn.dataset.vbSrc));
    });

    modal.querySelector('#vbImageUrl').addEventListener('input', (e) => updatePreview(e.target.value.trim()));
    modal.querySelector('#vbClearImgBtn').addEventListener('click', () => {
      modalUploadedUrl = '';
      modal.querySelector('#vbImageUrl').value = '';
      modal.querySelector('#vbPhotoFile').value = '';
      modal.querySelector('#vbUploadStatus').textContent = '';
      updatePreview('');
    });

    modal.querySelector('#vbPhotoFile').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const statusEl = modal.querySelector('#vbUploadStatus');
      const saveBtn = modal.querySelector('#saveVisionBtn');
      const lbl = modal.querySelector('#vbUploadLabel');
      saveBtn.disabled = true;
      lbl.textContent = 'Compressing & uploading…';
      statusEl.textContent = '';

      try {
        const res = await window.LifeOS.media.compressAndUploadImage(file, 'vision');
        modalUploadedUrl = res.url;
        updatePreview(res.url);
        statusEl.textContent = res.isLocalFallback
          ? `Compressed ${res.originalKb} KB → ${res.sizeKb} KB (saved locally offline)`
          : `Uploaded to Drive (${res.sizeKb} KB)`;
        lbl.textContent = 'Replace image';
      } catch (err) {
        statusEl.textContent = err.message;
        ui.toast(`Image upload failed: ${err.message}`, 'error');
        lbl.textContent = 'Choose image (compressed to 1200px JPEG → Drive)';
      } finally {
        saveBtn.disabled = false;
      }
    });

    modal.querySelector('#visionForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = modal.querySelector('#vbId').value || uid('vis');
      const existing = window.LifeOS.getState().VisionBoard.find((c) => c.id === id);
      const imageUrl = modalImgSourceMode === 'url'
        ? safeImg(modal.querySelector('#vbImageUrl').value.trim())
        : safeImg(modalUploadedUrl);

      const title = modal.querySelector('#vbTitle').value.trim();
      const affirmation = modal.querySelector('#vbAffirmation').value.trim();
      if (!title && !affirmation && !imageUrl) {
        ui.toast('Add an image, title, or affirmation.', 'error');
        return;
      }

      const defPos = getDefaultCanvasPosition(store.getActive('VisionBoard').length);
      store.upsertRecord('VisionBoard', {
        id,
        pillarIndex: Number(modal.querySelector('#vbPillar').value),
        title,
        affirmation,
        targetDate: modal.querySelector('#vbTargetDate').value,
        imageUrl,
        x: existing ? existing.x : defPos.x,
        y: existing ? existing.y : defPos.y,
        width: existing ? existing.width : defPos.width,
        height: existing ? existing.height : defPos.height,
        zIndex: existing ? existing.zIndex : nextZIndex(),
        deleted: false,
      });

      close();
      ui.toast(existing ? 'Vision card updated' : 'Vision card added', 'success');
    });

    modal.querySelector('#deleteVisionBtn').addEventListener('click', () => {
      const id = modal.querySelector('#vbId').value;
      if (!id) return;
      store.softDeleteWithUndo('VisionBoard', id, 'Vision card removed');
      close();
    });

    modal._setSrcMode = setSrcMode;
    modal._updatePreview = updatePreview;
    return modal;
  }

  function openVisionModal(cardId = null, defaults = {}) {
    const modal = ensureVisionModal();
    const existing = cardId
      ? window.LifeOS.getState().VisionBoard.find((c) => c.id === cardId)
      : null;

    const pillarSel = modal.querySelector('#vbPillar');
    pillarSel.innerHTML = getPillars().map((p) => `<option value="${p.pillarIndex}">${escapeHtml(p.title)}</option>`).join('');

    modal.querySelector('#visionModalTitle').textContent = existing ? 'Edit Vision Card' : 'Add Vision Card';
    modal.querySelector('#vbId').value = existing ? existing.id : '';
    pillarSel.value = existing ? String(existing.pillarIndex) : String(defaults.pillarIndex ?? 0);
    modal.querySelector('#vbTargetDate').value = existing ? (existing.targetDate || '') : '';
    modal.querySelector('#vbTitle').value = existing ? (existing.title || '') : '';
    modal.querySelector('#vbAffirmation').value = existing ? (existing.affirmation || '') : '';
    modal.querySelector('#vbUploadStatus').textContent = '';
    modal.querySelector('#vbPhotoFile').value = '';
    modal.querySelector('#vbUploadLabel').textContent = existing && existing.imageUrl ? 'Replace image' : 'Choose image (compressed to 1200px JPEG → Drive)';

    const existingUrl = existing ? (existing.imageUrl || '') : '';
    modalUploadedUrl = existingUrl;
    const isExternal = /^https?:\/\//i.test(existingUrl) && !existingUrl.includes('drive.google.com/thumbnail');
    modal.querySelector('#vbImageUrl').value = isExternal ? existingUrl : '';
    modal._setSrcMode(isExternal ? 'url' : 'upload');
    modal._updatePreview(existingUrl);

    modal.querySelector('#deleteVisionBtn').classList.toggle('hidden', !existing);
    modal.classList.remove('hidden');
  }

  ui.registerViewRenderer('vision', renderVisionView);
  window.LifeOS.vision = { openVisionModal };
})();
