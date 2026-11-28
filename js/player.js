const ALLOWED_ORIGINS = [
  "https://www.youtube.com",
  "https://www.youtube-nocookie.com",
];

const POLL_INTERVAL_MS = 1000;
const STATE_PROBE_TIMEOUT_MS = 4500;
const MAX_CREDIT_PER_TICK_MS = 2000;
// YouTube paints its "more videos" wall over the last couple of seconds, and no
// embed parameter can remove it. Bail out just before that happens instead.
const NEAR_END_MARGIN_S = 2;

/**
 * Wraps a YouTube iframe and reports genuine playback time.
 *
 * Credit comes from the player's own currentTime values (infoDelivery), not from
 * wall clock, so seeking, pausing, buffering and playlist auto-advance can never
 * inflate the daily budget.
 */
export class PlayerBridge {
  constructor({ container, embedUrl, onPlaybackTime, onStateChange, onEnded, onProgress, stopBeforeEnd = false }) {
    this.container = container;
    this.embedUrl = embedUrl;
    this.onPlaybackTime = onPlaybackTime || (() => {});
    this.onStateChange = onStateChange || (() => {});
    this.onEnded = onEnded || (() => {});
    this.onProgress = onProgress || (() => {});
    this.stopBeforeEnd = stopBeforeEnd;
    this.duration = null;
    this.currentTime = null;
    this.nearEndFired = false;
    this.widgetId = `kva-${Math.random().toString(36).slice(2, 10)}`;
    this.iframe = null;
    this.lastTime = null;
    this.lastState = -1;
    this.receivedAnyState = false;
    this.pollTimer = null;
    this.probeTimer = null;
    this.fallbackTimer = null;
    this.fallbackLastAt = null;
    this.destroyed = false;
    this.fallbackMode = false;
    this.originUsed = null;

    this.boundMessage = this.handleMessage.bind(this);
    this.boundVisibility = this.handleVisibility.bind(this);
  }

  mount() {
    window.addEventListener("message", this.boundMessage);
    document.addEventListener("visibilitychange", this.boundVisibility);

    this.iframe = document.createElement("iframe");
    this.iframe.src = this.embedUrl;
    this.iframe.title = "Video player";
    this.iframe.allow = "autoplay; encrypted-media; picture-in-picture";
    this.iframe.setAttribute("allowfullscreen", "");
    this.iframe.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
    this.iframe.addEventListener("load", () => this.handshake());
    this.container.appendChild(this.iframe);

    this.pollTimer = window.setInterval(() => this.requestTime(), POLL_INTERVAL_MS);
    this.probeTimer = window.setTimeout(() => {
      if (!this.receivedAnyState && !this.destroyed) this.enterFallback();
    }, STATE_PROBE_TIMEOUT_MS);

    return this.iframe;
  }

  post(payload) {
    if (!this.iframe || !this.iframe.contentWindow) return;
    for (const origin of this.originUsed ? [this.originUsed] : ALLOWED_ORIGINS) {
      try {
        this.iframe.contentWindow.postMessage(JSON.stringify(payload), origin);
      } catch {
        /* cross-origin posting is best effort */
      }
    }
  }

  handshake() {
    if (this.destroyed) return;
    const payload = { event: "listening", id: this.widgetId, channel: "widget" };
    this.post(payload);
    // The player may not be ready on first load; retry briefly.
    let attempts = 0;
    const retry = window.setInterval(() => {
      attempts += 1;
      this.post(payload);
      if (attempts >= 6 || this.receivedAnyState || this.destroyed) window.clearInterval(retry);
    }, 700);
    this.post({ event: "command", func: "playVideo", args: [], id: this.widgetId, channel: "widget" });
  }

  requestTime() {
    if (this.destroyed || this.fallbackMode) return;
    this.post({ event: "command", func: "getCurrentTime", args: [], id: this.widgetId, channel: "widget" });
  }

  handleMessage(event) {
    if (this.destroyed) return;
    if (!ALLOWED_ORIGINS.includes(event.origin)) return;
    this.originUsed = event.origin;

    let data = event.data;
    if (typeof data === "string") {
      try {
        data = JSON.parse(data);
      } catch {
        return;
      }
    }
    if (!data || typeof data !== "object") return;

    if (data.event === "onReady") {
      this.receivedAnyState = true;
      this.handshake();
      return;
    }

    if (data.event === "onStateChange") {
      this.receivedAnyState = true;
      this.exitFallback();
      this.applyState(Number(data.info), null);
      return;
    }

    if (data.event === "onError") {
      this.onStateChange?.("error");
      return;
    }

    if (data.event === "infoDelivery" && data.info && typeof data.info === "object") {
      const info = data.info;
      if (!this.receivedAnyState) {
        this.receivedAnyState = true;
        this.exitFallback();
      }
      if (typeof info.playerState === "number") this.applyState(info.playerState, info);
      else if (typeof info.currentTime === "number") {
        this.reportProgress(info);
        this.creditTime(info.currentTime, this.lastState);
      }
      return;
    }

    if (data.event === "initialDelivery" && data.info) {
      this.receivedAnyState = true;
      this.exitFallback();
      if (typeof data.info.playerState === "number") this.applyState(data.info.playerState, data.info);
      else this.reportProgress(data.info);
    }
  }

  /** Latest position/length for the on-screen progress bar. */
  reportProgress(info) {
    if (!info || typeof info !== "object") return;
    if (typeof info.duration === "number" && info.duration > 0) this.duration = info.duration;
    if (typeof info.currentTime === "number") {
      this.currentTime = info.currentTime;
      this.checkNearEnd(info.currentTime);
    }
    this.onProgress({ currentTime: this.currentTime, duration: this.duration, state: this.lastState });
  }

  applyState(state, info) {
    const previous = this.lastState;
    this.lastState = state;

    if (state !== 1) this.lastTime = null;

    if (info && typeof info.duration === "number" && info.duration > 0) {
      this.duration = info.duration;
    }
    if (info && typeof info.currentTime === "number") {
      this.currentTime = info.currentTime;
      this.checkNearEnd(info.currentTime);
      this.onProgress({ currentTime: this.currentTime, duration: this.duration, state });
    }

    if (state !== previous) {
      this.onStateChange?.(
        state === 1 ? "playing" : state === 2 ? "paused" : state === 0 ? "ended" : state === 3 ? "buffering" : state === 5 ? "cued" : "unknown"
      );
    }

    if (state === 0) {
      this.onEnded?.();
      return;
    }

    if (info && typeof info.currentTime === "number") this.creditTime(info.currentTime, state);
  }

  /**
   * A single video has a known length, so we can stop just short of the end.
   * A playlist advances on its own and reports no usable duration, so it is
   * left alone here.
   */
  checkNearEnd(currentTime) {
    if (!this.stopBeforeEnd || this.nearEndFired) return;
    if (!this.duration || this.duration <= NEAR_END_MARGIN_S * 2) return;
    if (this.duration - currentTime > NEAR_END_MARGIN_S) return;
    this.nearEndFired = true;
    this.onEnded?.();
  }

  creditTime(currentTime, state) {
    if (state !== 1) {
      this.lastTime = currentTime;
      return;
    }
    if (this.lastTime === null || this.lastTime === undefined) {
      this.lastTime = currentTime;
      return;
    }
    const deltaMs = (currentTime - this.lastTime) * 1000;
    this.lastTime = currentTime;
    if (deltaMs <= 0) return;
    this.onPlaybackTime(Math.min(deltaMs, MAX_CREDIT_PER_TICK_MS));
  }

  enterFallback() {
    if (this.fallbackMode) return;
    this.fallbackMode = true;
    this.fallbackLastAt = null;
    this.onStateChange?.("fallback");
    this.fallbackTimer = window.setInterval(() => this.fallbackTick(), 1000);
  }

  exitFallback() {
    if (!this.fallbackMode) return;
    this.fallbackMode = false;
    this.fallbackLastAt = null;
    if (this.fallbackTimer) window.clearInterval(this.fallbackTimer);
    this.fallbackTimer = null;
  }

  // Approximate mode: only used if the player never reports state.
  fallbackTick() {
    if (this.destroyed) return;
    if (document.hidden) {
      this.fallbackLastAt = null;
      return;
    }
    const now = performance.now();
    if (this.fallbackLastAt !== null) {
      const delta = now - this.fallbackLastAt;
      if (delta > 0 && delta <= MAX_CREDIT_PER_TICK_MS) this.onPlaybackTime(delta);
    }
    this.fallbackLastAt = now;
  }

  handleVisibility() {
    if (document.hidden) {
      this.lastTime = null;
      this.fallbackLastAt = null;
      this.command("pauseVideo");
    }
  }

  command(func, args = []) {
    this.post({ event: "command", func, args, id: this.widgetId, channel: "widget" });
  }

  pause() {
    this.lastTime = null;
    this.command("pauseVideo");
  }

  play() {
    this.command("playVideo");
  }

  togglePlay() {
    if (this.lastState === 1) this.pause();
    else this.play();
  }

  /** Jump to an absolute position in seconds. */
  seekTo(seconds) {
    const target = Number(seconds);
    if (!Number.isFinite(target) || target < 0) return;
    const capped = this.duration ? Math.min(target, this.duration) : target;
    // Seeking resets the credit baseline so the jump never counts as watched time.
    this.lastTime = null;
    this.command("seekTo", [capped, true]);
  }

  /**
   * Remove the iframe from the DOM entirely so a spent budget cannot be resumed
   * by reaching for the player's own controls.
   */
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    window.removeEventListener("message", this.boundMessage);
    document.removeEventListener("visibilitychange", this.boundVisibility);
    if (this.pollTimer) window.clearInterval(this.pollTimer);
    if (this.probeTimer) window.clearTimeout(this.probeTimer);
    if (this.fallbackTimer) window.clearInterval(this.fallbackTimer);
    this.pollTimer = this.probeTimer = this.fallbackTimer = null;

    if (this.iframe) {
      try {
        this.iframe.src = "about:blank";
      } catch {
        /* ignore */
      }
      this.iframe.remove();
      this.iframe = null;
    }
  }
}
