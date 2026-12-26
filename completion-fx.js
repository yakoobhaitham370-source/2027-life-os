/**
 * ============================================================================
 * 2027 Life OS — TickTick-Style Completion Chime & Pop Animation
 * - Zero external audio files (pure Web Audio API sine + triangle overtones)
 * - Task chime:  C6 -> G6
 * - Habit chime: C6 -> E6 -> G6
 * - Sound preference persisted in localStorage (`lifeos_2027_sound_enabled`)
 * - Safely unlocks AudioContext on user gesture; fails silently if blocked
 * - Respects `prefers-reduced-motion: reduce`
 * ============================================================================
 */
(() => {
  'use strict';

  const STORAGE_KEY = 'lifeos_2027_sound_enabled';
  const POP_CLASS = 'los-done-pop';
  const POP_DURATION_MS = 480;
  const ROW_SELECTOR =
    '.task-item, .habit-row, .mit-item, .task-row, .habit-mini-card, .habit-full-card, .linked-item, [data-completion-fx]';

  // Frequencies (Hz)
  const CHIMES = {
    task: [
      { freq: 1046.5, start: 0.0,   decay: 0.20, gain: 0.12 }, // C6
      { freq: 1567.98, start: 0.068, decay: 0.26, gain: 0.13 }, // G6
    ],
    habit: [
      { freq: 1046.5, start: 0.0,   decay: 0.19, gain: 0.11 }, // C6
      { freq: 1318.51, start: 0.062, decay: 0.21, gain: 0.115 }, // E6
      { freq: 1567.98, start: 0.124, decay: 0.30, gain: 0.13 }, // G6
    ],
  };

  let audioCtx = null;

  function isEnabled() {
    try {
      const val = localStorage.getItem(STORAGE_KEY);
      if (val === null) return true; // default enabled
      return val !== 'false' && val !== '0';
    } catch {
      return true;
    }
  }

  function setEnabled(flag) {
    const next = Boolean(flag);
    try {
      localStorage.setItem(STORAGE_KEY, next ? 'true' : 'false');
    } catch {
      // Ignore storage errors (private mode / quota)
    }
    return next;
  }

  function prefersReducedMotion() {
    try {
      return Boolean(
        window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      );
    } catch {
      return false;
    }
  }

  function getAudioContext() {
    if (audioCtx) return audioCtx;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      audioCtx = new Ctx();
      return audioCtx;
    } catch {
      return null;
    }
  }

  function unlockAudio() {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        const res = ctx.resume();
        if (res && typeof res.catch === 'function') res.catch(() => {});
      }
    } catch {
      // Fail silently on restricted WebViews
    }
  }

  // Unlock AudioContext on first user gesture
  ['pointerdown', 'keydown', 'touchend'].forEach((evt) => {
    window.addEventListener(evt, unlockAudio, { passive: true, once: true });
  });

  function playNote(ctx, master, baseTime, note) {
    const t0 = baseTime + note.start;
    const tAttack = t0 + 0.008;
    const tEnd = t0 + note.decay;

    // Soft sine fundamental
    const sineOsc = ctx.createOscillator();
    const sineGain = ctx.createGain();
    sineOsc.type = 'sine';
    sineOsc.frequency.setValueAtTime(note.freq, t0);

    sineGain.gain.setValueAtTime(0.0001, t0);
    sineGain.gain.linearRampToValueAtTime(note.gain, tAttack);
    sineGain.gain.exponentialRampToValueAtTime(0.0001, tEnd);

    sineOsc.connect(sineGain);
    sineGain.connect(master);
    sineOsc.start(t0);
    sineOsc.stop(tEnd + 0.02);

    // Delicate triangle overtone shimmer (octave up, subtle gain)
    const triOsc = ctx.createOscillator();
    const triGain = ctx.createGain();
    triOsc.type = 'triangle';
    triOsc.frequency.setValueAtTime(note.freq * 2, t0);

    triGain.gain.setValueAtTime(0.0001, t0);
    triGain.gain.linearRampToValueAtTime(note.gain * 0.28, tAttack);
    triGain.gain.exponentialRampToValueAtTime(0.0001, t0 + note.decay * 0.72);

    triOsc.connect(triGain);
    triGain.connect(master);
    triOsc.start(t0);
    triOsc.stop(tEnd + 0.02);
  }

  function play(kind = 'task') {
    if (!isEnabled()) return;
    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const schedule = () => {
        try {
          const notes = CHIMES[kind] || CHIMES.task;
          const now = ctx.currentTime + 0.005;

          const master = ctx.createGain();
          master.gain.setValueAtTime(0.9, now);
          master.connect(ctx.destination);

          notes.forEach((n) => playNote(ctx, master, now, n));

          // Disconnect master cleanly after decay finishes
          const totalMs = Math.ceil((notes[notes.length - 1].start + notes[notes.length - 1].decay + 0.1) * 1000);
          setTimeout(() => {
            try { master.disconnect(); } catch {}
          }, totalMs);
        } catch {
          // Silent failure
        }
      };

      if (ctx.state === 'suspended') {
        const res = ctx.resume();
        if (res && typeof res.then === 'function') {
          res.then(schedule).catch(() => {});
        } else {
          schedule();
        }
      } else {
        schedule();
      }
    } catch {
      // Fail silently if Web Audio is blocked on mobile WebView
    }
  }

  function trigger(targetEl, kind = 'task') {
    play(kind);

    if (!targetEl || typeof targetEl.closest !== 'function') return;
    if (prefersReducedMotion()) return;

    try {
      const row = targetEl.closest(ROW_SELECTOR) || targetEl;
      if (!row || !row.classList) return;

      row.classList.remove(POP_CLASS);
      // Force reflow so rapid consecutive check-ins re-trigger cleanly
      void row.offsetWidth;
      row.classList.add(POP_CLASS);

      if (row._losPopTimer) {
        clearTimeout(row._losPopTimer);
      }

      const cleanup = () => {
        row.classList.remove(POP_CLASS);
        if (row._losPopTimer) {
          clearTimeout(row._losPopTimer);
          row._losPopTimer = null;
        }
      };

      row.addEventListener('animationend', cleanup, { once: true });
      row._losPopTimer = setTimeout(cleanup, POP_DURATION_MS + 100);
    } catch {
      // Never break UI state updates
    }
  }

  window.LifeOSCompletionFX = {
    play,
    trigger,
    isEnabled,
    setEnabled,
  };
})();
