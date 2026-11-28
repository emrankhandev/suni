const ACTIVITY_EVENTS = ["pointerdown", "keydown", "wheel", "touchstart", "mousemove"];

export class IdleLock {
  constructor({ getTimeoutMs, onIdle, onHoldStart, onHoldEnd } = {}) {
    this.getTimeoutMs = getTimeoutMs || (() => 10 * 60000);
    this.onIdle = onIdle || (() => {});
    this.onHoldStart = onHoldStart || (() => {});
    this.onHoldEnd = onHoldEnd || (() => {});
    this.suspended = false;
    this.armed = false;
    this.hiddenAt = 0;
    this.timer = null;
    this.lastActivity = Date.now();
    this.boundActivity = this.noteActivity.bind(this);
    this.boundVisibility = this.handleVisibility.bind(this);
  }

  start() {
    for (const event of ACTIVITY_EVENTS) {
      window.addEventListener(event, this.boundActivity, { passive: true, capture: true });
    }
    document.addEventListener("visibilitychange", this.boundVisibility);
    this.armed = true;
    this.lastActivity = Date.now();
    this.schedule();
  }

  stop() {
    for (const event of ACTIVITY_EVENTS) {
      window.removeEventListener(event, this.boundActivity, { capture: true });
    }
    document.removeEventListener("visibilitychange", this.boundVisibility);
    this.armed = false;
    this.clearTimer();
  }

  clearTimer() {
    if (this.timer) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
  }

  setSuspended(value) {
    this.suspended = Boolean(value);
    if (this.suspended) {
      this.clearTimer();
      this.lastActivity = Date.now();
    } else {
      this.noteActivity();
    }
  }

  noteActivity() {
    this.lastActivity = Date.now();
    if (this.suspended || !this.armed) return;
    this.schedule();
  }

  schedule() {
    this.clearTimer();
    if (this.suspended || !this.armed) return;
    const timeout = this.getTimeoutMs();
    if (!timeout || timeout <= 0) return;
    const elapsed = Date.now() - this.lastActivity;
    const wait = Math.max(0, timeout - elapsed);
    this.timer = window.setTimeout(() => {
      this.timer = null;
      if (this.suspended) return;
      const idleFor = Date.now() - this.lastActivity;
      if (idleFor >= this.getTimeoutMs()) this.onIdle();
      else this.schedule();
    }, wait);
  }

  handleVisibility() {
    if (document.hidden) {
      this.hiddenAt = Date.now();
      this.clearTimer();
      return;
    }
    const timeout = this.getTimeoutMs();
    const away = this.hiddenAt ? Date.now() - this.hiddenAt : 0;
    this.hiddenAt = 0;
    if (!this.suspended && this.armed && timeout > 0 && away >= timeout) {
      this.onIdle();
      return;
    }
    this.noteActivity();
  }
}

/**
 * Press-and-hold progress control. Fills over durationMs using rAF.
 *
 * Pointer users must hold. Keyboard and assistive-tech users get a single
 * press instead — holding a key for a precise duration is not a reasonable
 * interaction for someone who cannot see the progress ring.
 */
export function attachHold(target, { durationMs = 1500, onComplete, onChange } = {}) {
  let raf = null;
  let startedAt = 0;
  let holding = false;
  let finished = false;

  function setProgress(value) {
    target.style.setProperty("--p", String(value));
    target.setAttribute("aria-valuenow", String(Math.round(value * 100)));
    onChange?.(value);
  }

  function tick() {
    const elapsed = performance.now() - startedAt;
    const progress = Math.min(1, elapsed / durationMs);
    setProgress(progress);
    if (progress >= 1) {
      holding = false;
      finished = true;
      cancel();
      onComplete?.();
      return;
    }
    raf = requestAnimationFrame(tick);
  }

  function begin(event) {
    if (event && event.button !== undefined && event.button !== 0) return;
    if (holding || finished) return;
    holding = true;
    startedAt = performance.now();
    target.classList.add("holding");
    raf = requestAnimationFrame(tick);
  }

  function cancel() {
    if (raf) cancelAnimationFrame(raf);
    raf = null;
    if (holding) {
      holding = false;
      target.classList.remove("holding");
      setProgress(0);
    }
  }

  function onPointerDown(event) {
    event.preventDefault();
    target.setPointerCapture?.(event.pointerId);
    begin(event);
  }

  // One press is enough: no hold duration to judge without sight.
  function onKeyDown(event) {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    if (finished) return;
    holding = true;
    startedAt = performance.now();
    target.classList.add("holding");
    setProgress(1);
    finished = true;
    window.setTimeout(() => {
      holding = false;
      target.classList.remove("holding");
      onComplete?.();
    }, 240);
  }

  target.addEventListener("pointerdown", onPointerDown);
  target.addEventListener("pointerup", cancel);
  target.addEventListener("pointercancel", cancel);
  target.addEventListener("pointerleave", cancel);
  target.addEventListener("keydown", onKeyDown);

  setProgress(0);

  return {
    destroy() {
      cancel();
      target.removeEventListener("pointerdown", onPointerDown);
      target.removeEventListener("pointerup", cancel);
      target.removeEventListener("pointercancel", cancel);
      target.removeEventListener("pointerleave", cancel);
      target.removeEventListener("keydown", onKeyDown);
    },
  };
}
