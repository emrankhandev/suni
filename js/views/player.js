import { el, ICONS, svg } from "../dom.js";
import { PlayerBridge } from "../player.js";
import { embedUrlFor } from "../youtube.js";

/**
 * Opens the full-screen player overlay.
 * `onRequestClose` is called for Escape/back-button intent; teardown is always
 * done through the returned destroy(), so routing stays in one place.
 */
export function openPlayer({ entry, entries, onRequestClose, onNext, onTime, onEnded, onErrorState }) {
  const root = document.getElementById("overlay-root");
  const index = entries.findIndex(
    (candidate) => candidate.itemId === entry.itemId && candidate.shelfId === entry.shelfId
  );
  const nextEntry = index >= 0 && index + 1 < entries.length ? entries[index + 1] : null;

  const stage = el("div.player-stage");
  // Transparent shield over the iframe. YouTube's suggested-video wall is drawn
  // inside its cross-origin frame, so its buttons can't be removed — but they
  // can't be clicked either if every pointer event lands on this layer instead.
  const shield = el("div.player-shield", { "aria-hidden": "true" });
  // Covers the iframe when playback ends. YouTube's "more videos" wall is
  // painted inside its cross-origin frame, so it can only be hidden, not styled.
  const curtain = el("div.player-curtain", { hidden: true });
  const chrome = el("div.player-chrome");
  const endPanel = el("div.player-end", { hidden: true });

  const raiseCurtain = () => { curtain.hidden = false; };

  const back = el("button.icon-btn", { type: "button", "aria-label": "Close video", onClick: () => onRequestClose() }, svg(ICONS.back));
  const nextBtn = nextEntry
    ? el("button.player-next", { type: "button", onClick: () => onNext(nextEntry) }, el("span", { text: "Next" }), svg(ICONS.next))
    : null;

  // Our own transport controls: the click shield keeps the iframe inert, so the
  // kid needs a progress bar and back/forward that we own.
  const elapsedLabel = el("span.player-time", { text: "0:00" });
  const totalLabel = el("span.player-time", { text: "0:00" });
  const fill = el("div.player-progress-fill");
  const knob = el("div.player-progress-knob");
  const track = el("div.player-progress-track", { role: "slider", tabindex: "0",
    "aria-label": "Video progress", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": "0" },
    fill, knob);

  const playButton = el("button.player-play", { type: "button", "aria-label": "Pause" }, svg(ICONS.pause));
  const rewindButton = el("button.player-skip", { type: "button", "aria-label": "Back 10 seconds" }, svg(ICONS.back10));
  const forwardButton = el("button.player-skip", { type: "button", "aria-label": "Forward 10 seconds" }, svg(ICONS.forward10));

  chrome.appendChild(
    el("div.player-top", back, el("div.player-title", { text: entry.title || "Video" }), nextBtn)
  );

  // Controls live on the stage so they hug the video edges; they fade in on
  // movement and fade out again while watching.
  const controls = el("div.player-controls",
    el("div.player-progress", track),
    el("div.player-transport",
      elapsedLabel, rewindButton, playButton, forwardButton, totalLabel
    )
  );

  const panel = el("div.player",
    { role: "dialog", "aria-modal": "true", "aria-label": entry.title || "Video" },
    stage, chrome, endPanel
  );

  const bridge = new PlayerBridge({
    container: stage,
    embedUrl: embedUrlFor(
      entry.isPlaylist ? { kind: "playlist", playlistId: entry.playlistId } : { kind: "videos" },
      entry.itemId,
      { origin: location.origin.startsWith("http") ? location.origin : undefined }
    ),
    // A single video stops just before YouTube's end wall appears; a playlist
    // is left to advance on its own.
    stopBeforeEnd: !entry.isPlaylist,
    onPlaybackTime: (delta) => onTime(delta),
    onEnded: () => scheduleEnd(),
    onProgress: ({ currentTime, duration, state }) => updateProgress(currentTime, duration, state),
    onStateChange: (state) => {
      if (state === "ended") scheduleEnd();
      if (state === "error") showUnavailablePanel();
      if (state === "error" || state === "fallback") onErrorState?.(state);
    },
  });

  /* ---------- Our transport controls ---------- */

  let duration = 0;
  let currentTime = 0;
  let scrubbing = false;

  let hideTimer = null;
  function showChromeTemporarily() {
    window.clearTimeout(hideTimer);
    chrome.classList.remove("dimmed");
    controls.classList.remove("dimmed");
    hideTimer = window.setTimeout(() => {
      chrome.classList.add("dimmed");
      controls.classList.add("dimmed");
    }, 2600);
  }

  function formatClock(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const mm = h ? String(m).padStart(2, "0") : String(m);
    return h ? `${h}:${mm}:${String(s).padStart(2, "0")}` : `${mm}:${String(s).padStart(2, "0")}`;
  }

  function paintProgress() {
    const pct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
    fill.style.width = `${pct}%`;
    knob.style.left = `${pct}%`;
    elapsedLabel.textContent = formatClock(currentTime);
    totalLabel.textContent = formatClock(duration);
    track.setAttribute("aria-valuenow", String(Math.round(pct)));
    track.setAttribute("aria-valuetext", `${formatClock(currentTime)} of ${formatClock(duration)}`);
  }

  function updateProgress(time, total, state) {
    if (typeof total === "number" && total > 0) duration = total;
    if (!scrubbing && typeof time === "number") currentTime = time;
    if (state === 1) playButton.replaceChildren(svg(ICONS.pause));
    if (state === 2) playButton.replaceChildren(svg(ICONS.play));
    paintProgress();
  }

  function seekFromPointer(event) {
    const rect = track.getBoundingClientRect();
    if (!rect.width || !duration) return;
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    currentTime = ratio * duration;
    paintProgress();
    bridge.seekTo(currentTime);
  }

  track.addEventListener("pointerdown", (event) => {
    scrubbing = true;
    track.setPointerCapture?.(event.pointerId);
    seekFromPointer(event);
  });
  track.addEventListener("pointermove", (event) => {
    if (scrubbing) seekFromPointer(event);
  });
  const endScrub = () => { scrubbing = false; };
  track.addEventListener("pointerup", endScrub);
  track.addEventListener("pointercancel", endScrub);

  track.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const step = event.key === "ArrowLeft" ? -10 : 10;
      currentTime = Math.max(0, Math.min(duration || currentTime + step, currentTime + step));
      paintProgress();
      bridge.seekTo(currentTime);
    }
  });

  // Keep the bar up while it's being used, even mid-drag.
  for (const type of ["pointerenter", "pointerdown", "focusin"]) {
    controls.addEventListener(type, () => {
      window.clearTimeout(hideTimer);
      controls.classList.remove("dimmed");
    });
  }
  for (const type of ["pointerleave", "focusout"]) {
    controls.addEventListener(type, () => showChromeTemporarily());
  }

  playButton.addEventListener("click", () => bridge.togglePlay());
  rewindButton.addEventListener("click", () => {
    currentTime = Math.max(0, currentTime - 10);
    paintProgress();
    bridge.seekTo(currentTime);
  });
  forwardButton.addEventListener("click", () => {
    currentTime = Math.min(duration || currentTime + 10, currentTime + 10);
    paintProgress();
    bridge.seekTo(currentTime);
  });

  if (entry.isPlaylist) {
    // YouTube's playlist player owns the sequence; per-item seeking is unreliable.
    rewindButton.hidden = true;
    forwardButton.hidden = true;
  }

  paintProgress();

  let endTimer = null;
  /**
   * A playlist reports "ended" between items too. Waiting briefly lets it
   * advance on its own; only a stall lands on our panel.
   */
  function scheduleEnd() {
    if (!entry.isPlaylist) { showEndPanel(); return; }
    window.clearTimeout(endTimer);
    endTimer = window.setTimeout(() => showEndPanel(), 3000);
  }

  function showEndPanel() {
    if (endPanel.hidden === false && endPanel.dataset.kind === "ended") return;
    window.clearTimeout(endTimer);
    endPanel.dataset.kind = "ended";
    raiseCurtain();
    // Remove the iframe so YouTube's end screen never shows behind our panel.
    // Playlists keep theirs so advancing between items still works.
    if (!entry.isPlaylist) bridge.destroy();
    endPanel.replaceChildren(
      el("div.player-end-card",
        el("h2", { text: "That's the end" }),
        el("p", { text: nextEntry ? "Watch the next one, or go back." : "Nice watching." }),
        el("div.player-end-actions",
          el("button.btn.btn-primary", { type: "button", text: "Back to shelf", onClick: () => onRequestClose() }),
          nextEntry ? el("button.btn", { type: "button", text: "Next video", onClick: () => onNext(nextEntry) }) : null
        )
      )
    );
    endPanel.hidden = false;
    controls.hidden = true;
    chrome.classList.remove("dimmed");
  }

  // A private, removed, or embedding-disabled video makes the player paint its
  // own broken frame. Replace it with something clean instead of leaving it up.
  function showUnavailablePanel() {
    if (endPanel.hidden === false && endPanel.dataset.kind === "error") return;
    endPanel.dataset.kind = "error";
    raiseCurtain();
    endPanel.replaceChildren(
      el("div.player-end-card",
        el("h2", { text: "This video can't play here" }),
        el("p", { text: "It may be private, removed, or only playable on YouTube itself." }),
        el("div.player-end-actions",
          nextEntry ? el("button.btn", { type: "button", text: "Next video", onClick: () => onNext(nextEntry) }) : null,
          el("button.btn.btn-primary", { type: "button", text: "Back to shelf", onClick: () => onRequestClose() })
        )
      )
    );
    endPanel.hidden = false;
    controls.hidden = true;
    chrome.classList.add("dimmed");
    bridge.destroy();
  }

  function onKey(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      onRequestClose();
    }
  }

  panel.addEventListener("pointermove", showChromeTemporarily);
  panel.addEventListener("pointerdown", showChromeTemporarily);
  document.addEventListener("keydown", onKey, true);

  stage.append(shield, curtain, controls);
  root.appendChild(panel);
  bridge.mount();
  showChromeTemporarily();
  back.focus({ preventScroll: true });

  return {
    destroy() {
      window.clearTimeout(hideTimer);
      window.clearTimeout(endTimer);
      document.removeEventListener("keydown", onKey, true);
      bridge.destroy();
      panel.remove();
      endPanel.replaceChildren();
    },
    pause: () => bridge.pause(),
  };
}
