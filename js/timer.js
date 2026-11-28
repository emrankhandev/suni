import { getLibrary, dailyBudgetMs, resetDayIfNeeded, save } from "./state.js";

const WARNING_LABELS = {
  5: "5 minutes left",
  1: "1 minute left",
  2: "2 minutes left",
  10: "10 minutes left",
  15: "15 minutes left",
};

export class Timer {
  constructor({ onWarning, onLimit, onResumed } = {}) {
    this.onWarning = onWarning || (() => {});
    this.onLimit = onLimit || (() => {});
    this.onResumed = onResumed || (() => {});
    this.limitFired = false;
    this.enabled = true;
  }

  get usedMs() {
    return getLibrary().watch.usedMs;
  }

  get budgetMs() {
    return dailyBudgetMs();
  }

  get remainingMs() {
    return Math.max(0, this.budgetMs - this.usedMs);
  }

  get isExhausted() {
    return this.remainingMs <= 0;
  }

  checkDay() {
    if (resetDayIfNeeded()) {
      this.limitFired = false;
      return true;
    }
    return false;
  }

  /** Called only while a video is genuinely playing. */
  addUsed(deltaMs) {
    if (!this.enabled) return;
    const delta = Number(deltaMs);
    if (!Number.isFinite(delta) || delta <= 0) return;
    this.checkDay();

    const lib = getLibrary();
    lib.watch.usedMs += delta;
    save();
    this.evaluate();
  }

  evaluate() {
    const lib = getLibrary();
    const remaining = this.remainingMs;

    // A parent grant (+15 min) must re-arm the limiter for a future exhaustion.
    if (remaining > 0 && this.limitFired) {
      this.limitFired = false;
      this.onResumed?.();
    }

    for (const threshold of lib.settings.warnAtMinutes) {
      const minutes = Number(threshold);
      if (!Number.isFinite(minutes) || minutes <= 0) continue;
      if (!lib.watch.warned.includes(minutes) && remaining <= minutes * 60000) {
        lib.watch.warned.push(minutes);
        save();
        if (remaining > 0) this.onWarning(minutes, WARNING_LABELS[minutes] || `${minutes} minutes left`);
      }
    }

    if (remaining <= 0 && !this.limitFired) {
      this.limitFired = true;
      this.onLimit();
    }
  }

  resetLimitFlag() {
    this.limitFired = false;
  }
}
