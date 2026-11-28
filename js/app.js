import { el, toast, openModal } from "./dom.js";
import { getLibrary, save, resetDayIfNeeded, appName } from "./state.js";
import { verifyPassword } from "./auth.js";
import { Timer } from "./timer.js";
import { IdleLock } from "./idle.js";
import { renderHome, renderShelfGrid, renderPlaylistView, shelfEntries } from "./views/home.js";
import { openPlayer } from "./views/player.js";
import { clearLock, renderIdleLock, renderTimeUpLock, renderSetupWizard, requireSetup } from "./views/locks.js";
import { openParentPanel } from "./views/parent.js";

const DEBUG = new URLSearchParams(location.search).has("debug");

const runtime = {
  player: null,
  parent: null,
  lock: null,
  idle: null,
  timer: null,
  stack: [{ view: "home" }],
  hud: null,
  ready: false,
};

/* ---------------- Time enforcement ---------------- */

function buildTimer() {
  runtime.timer = new Timer({
    onWarning: (minutes, label) => toast(label, { duration: 4200 }),
    onLimit: () => handleLimitReached(),
  });
}

function handleLimitReached() {
  showTimeUp();
}

function showTimeUp() {
  if (runtime.lock === "timeup") return;
  runtime.lock = "timeup";
  clearLock();
  destroyPlayer();
  dropPlayerRoute();
  renderCurrentView({ force: true });
  renderTimeUpLock({
    onParent: () => {
      runtime.lock = null;
      clearLock();
      openParent({ fromLock: true });
    },
  });
}

function buildIdle() {
  runtime.idle = new IdleLock({
    getTimeoutMs: () => getLibrary().settings.idleLockMinutes * 60000,
    onIdle: () => {
      if (runtime.player || runtime.parent || runtime.lock) return;
      showIdleLock();
    },
  });
  runtime.idle.start();
}

function showIdleLock() {
  runtime.lock = "idle";
  clearLock();
  renderIdleLock({
    holdMs: getLibrary().settings.holdToResumeMs,
    onUnlocked: () => {
      runtime.lock = null;
      clearLock();
      runtime.idle.noteActivity();
    },
    onParent: () => {
      runtime.lock = null;
      clearLock();
      openParent();
    },
  });
}

/* ---------------- Kid views ---------------- */

function renderHomeView() {
  renderHome({
    library: getLibrary(),
    onOpenVideo: (entry) => openVideo(entry),
    onOpenPlaylist: (shelfId) => navigate({ view: "playlist", shelfId }),
    onSeeAll: (shelfId) => navigate({ view: "grid", shelfId }),
    onOpenShelf: (shelfId) => openShelf(shelfId),
    onOpenParent: () => openParent(),
    onAddContent: () => openParent({ tab: getLibrary().shelves.length ? "add" : "shelves" }),
  });
}

/** Open whichever view a shelf needs; used by the drawer menu. */
function openShelf(shelfId) {
  const shelf = getLibrary().shelves.find((entry) => entry.id === shelfId);
  if (!shelf) return;
  const top = runtime.stack[runtime.stack.length - 1];

  if (shelf.kind === "playlist") {
    if (top.view === "playlist" && top.shelfId === shelfId) return;
    navigate({ view: "playlist", shelfId });
    return;
  }
  if (top.view === "grid" && top.shelfId === shelfId) return;
  navigate({ view: "grid", shelfId });
}

function renderGrid(shelfId) {
  const shelf = getLibrary().shelves.find((entry) => entry.id === shelfId);
  if (!shelf) {
    runtime.stack.pop();
    renderHomeView();
    return;
  }
  renderShelfGrid({
    shelf,
    library: getLibrary(),
    onOpenVideo: (entry) => openVideo(entry),
    onOpenShelf: (shelfId) => openShelf(shelfId),
    onBack: () => history.back(),
  });
}

function renderPlaylist(shelfId) {
  const shelf = getLibrary().shelves.find((entry) => entry.id === shelfId);
  if (!shelf) {
    runtime.stack.pop();
    renderHomeView();
    return;
  }
  renderPlaylistView({
    shelf,
    library: getLibrary(),
    onOpenVideo: (entry) => openVideo(entry),
    onOpenShelf: (shelfId) => openShelf(shelfId),
    onHideList: (id) => openWholePlaylist(id),
    onBack: () => history.back(),
  });
}

/** Play an un-expanded playlist through YouTube's own playlist player. */
function openWholePlaylist(shelfId) {
  if (runtime.timer.isExhausted) { showTimeUp(); return; }
  if (runtime.player) return;

  const shelf = getLibrary().shelves.find((entry) => entry.id === shelfId);
  if (!shelf || !shelf.playlistId) return;

  playerEntries = [{
    shelfId: shelf.id,
    itemId: null,
    isPlaylist: true,
    playlistId: shelf.playlistId,
    title: shelf.title,
  }];
  playerIndex = 0;

  suspendIdle(true);
  document.body.classList.add("playing");
  mountPlayer();
  pushRoute({ view: "player" });
}

function renderCurrentView({ force = false } = {}) {
  const top = runtime.stack[runtime.stack.length - 1];
  const key = top.view === "grid" || top.view === "playlist"
    ? `${top.view}:${top.shelfId}`
    : "home";
  // Re-rendering an identical view would throw away shelf scroll position.
  if (!force && runtime.renderedKey === key) return;
  runtime.renderedKey = key;
  if (top.view === "grid") renderGrid(top.shelfId);
  else if (top.view === "playlist") renderPlaylist(top.shelfId);
  else renderHomeView();
}

/** Push a route without repainting the view underneath it. */
function pushRoute(next) {
  runtime.stack.push(next);
  history.pushState({ depth: runtime.stack.length - 1 }, "");
}

function navigate(next) {
  pushRoute(next);
  renderCurrentView();
}

/** Drop any player route so the back stack matches what is on screen. */
function dropPlayerRoute() {
  const last = runtime.stack[runtime.stack.length - 1];
  if (last && last.view === "player") {
    runtime.stack.pop();
    history.replaceState({ depth: runtime.stack.length - 1 }, "");
  }
}

/* ---------------- Player ---------------- */

let playerEntries = [];
let playerIndex = 0;

function openVideo(entry) {
  if (runtime.timer.isExhausted) { showTimeUp(); return; }
  if (runtime.player) return;

  const lib = getLibrary();
  const shelf = lib.shelves.find((candidate) => candidate.id === entry.shelfId);
  if (!shelf) return;

  if (shelf.kind === "playlist" && !shelf.expanded && !shelf.playlistId) {
    toast("This shelf has no playlist link yet.");
    return;
  }

  const { entries } = shelfEntries(lib, entry.shelfId);
  if (shelf.kind === "playlist" && !shelf.expanded) {
    playerEntries = [{ ...entry, isPlaylist: true, playlistId: shelf.playlistId }];
    playerIndex = 0;
  } else {
    playerEntries = entries;
    playerIndex = Math.max(0, entries.findIndex((candidate) => candidate.itemId === entry.itemId));
  }

  if (!playerEntries.length) return;

  suspendIdle(true);
  document.body.classList.add("playing");
  mountPlayer();
  pushRoute({ view: "player" });
}

function mountPlayer() {
  const entry = playerEntries[playerIndex];
  if (!entry) return;

  runtime.player = openPlayer({
    entry,
    entries: playerEntries,
    onRequestClose: () => closePlayerRoute(),
    onNext: (nextEntry) => {
      const index = playerEntries.findIndex(
        (candidate) => candidate.shelfId === nextEntry.shelfId && candidate.itemId === nextEntry.itemId
      );
      if (index < 0) return;
      playerIndex = index;
      destroyPlayer();
      mountPlayer();
      updateHud();
    },
    onTime: (delta) => {
      runtime.timer.addUsed(delta);
      updateHud();
    },
    onErrorState: (state) => {
      if (state === "fallback") toast("Timing is approximate in this browser.", { duration: 3500 });
    },
  });
}

function destroyPlayer() {
  if (!runtime.player) return;
  runtime.player.destroy();
  runtime.player = null;
  document.body.classList.remove("playing");
  suspendIdle(false);
}

function suspendIdle(active) {
  runtime.idle?.setSuspended(active);
}

function closePlayerRoute() {
  destroyPlayer();
  dropPlayerRoute();
  renderCurrentView();
}

/* ---------------- Parent ---------------- */

async function openParent({ fromLock = false, tab = "time" } = {}) {
  if (runtime.parent) return;

  // Always ask for the password, even if the parent area was opened moments ago.
  const granted = await promptParentPassword();
  if (!granted) {
    if (fromLock && runtime.timer.isExhausted) showTimeUp();
    return;
  }

  suspendIdle(true);
  runtime.parent = openParentPanel({
    initialTab: tab,
    onExit: () => {
      runtime.parent = null;
      suspendIdle(false);
      document.title = appName();
      if (runtime.timer.isExhausted) showTimeUp();
      else renderCurrentView({ force: true });
      updateHud();
    },
  });
  updateHud();
}

function promptParentPassword() {
  return new Promise((resolve) => {
    const input = el("input.input", { type: "password", autocomplete: "current-password", placeholder: "Parent password" });
    const error = el("div.field-error", { role: "alert" });
    const submit = el("button.btn.btn-primary", { type: "submit", text: "Unlock" });
    let settled = false;

    const form = el("form", {
      onSubmit: async (event) => {
        event.preventDefault();
        error.textContent = "";
        submit.disabled = true;
        const result = await verifyPassword(input.value);
        submit.disabled = false;
        if (result.ok) {
          settled = true;
          handle.close();
          resolve(true);
          return;
        }
        error.textContent = result.reason || "Wrong password.";
        input.value = "";
        input.focus();
      },
    },
      el("div.field", el("label", { text: "Parent password" }), input),
      error,
      el("div.modal-actions",
        el("button.btn.btn-ghost", {
          type: "button", text: "Cancel",
          onClick: () => { settled = true; handle.close(); resolve(false); },
        }),
        submit
      )
    );

    const handle = openModal({
      title: "Grown-ups only",
      subtitle: "Enter the parent password to open the parent area.",
      content: form,
      onClose: () => { if (!settled) resolve(false); },
    });
    window.setTimeout(() => input.focus(), 40);
  });
}

/* ---------------- Back button ---------------- */

window.addEventListener("popstate", () => {
  if (runtime.stack.length > 1) runtime.stack.pop();
  destroyPlayer();
  runtime.parent?.close();
  runtime.parent = null;
  suspendIdle(false);
  if (!runtime.lock) renderCurrentView();
  updateHud();
});

/* ---------------- Single-tab guard ---------------- */

function startTabGuard() {
  if (!("BroadcastChannel" in window)) return;
  const channel = new BroadcastChannel("kva.tab");
  const myId = Math.random().toString(36).slice(2);
  let blocked = false;

  channel.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || data.from === myId) return;
    // An already-open tab answers a ping so the newcomer is the one that stands down.
    if (data.type === "ping") {
      channel.postMessage({ type: "pong", from: myId });
      return;
    }
    if (data.type === "pong" && !blocked) {
      blocked = true;
      showBlockedScreen();
    }
  });

  channel.postMessage({ type: "ping", from: myId });
  channel.addEventListener("close", () => channel.close());
}

function showBlockedScreen() {
  document.getElementById("app").replaceChildren(
    el("div.blocked-screen",
      el("div",
        el("h1", { text: "Already open", style: { fontSize: "24px", marginBottom: "10px" } }),
        el("p", { text: "The video app is already open in another tab. Close this one.", style: { color: "var(--muted)" } }),
        el("button.btn", {
          type: "button", text: "Use this tab instead",
          style: { marginTop: "20px" },
          onClick: () => location.reload(),
        })
      )
    )
  );
}

/* ---------------- Debug HUD ---------------- */

function mountHud() {
  if (!DEBUG) return;
  runtime.hud = el("div.hud");
  document.body.appendChild(runtime.hud);
  window.__kva = {
    library: () => getLibrary(),
    setDay: (day) => {
      const lib = getLibrary();
      lib.watch.day = String(day);
      lib.watch.usedMs = 0;
      lib.watch.warned = [];
      save({ immediate: true });
      runtime.timer.resetLimitFlag();
      updateHud();
    },
    addUsed: (ms) => {
      getLibrary().watch.usedMs += Number(ms) || 0;
      save({ immediate: true });
      runtime.timer.evaluate();
      updateHud();
    },
    resetAll: () => { localStorage.removeItem("kva.library.v1"); location.reload(); },
    state: () => ({ used: runtime.timer.usedMs, remaining: runtime.timer.remainingMs }),
  };
  updateHud();
}

function updateHud() {
  if (!runtime.hud || !runtime.timer) return;
  const lib = getLibrary();
  runtime.hud.textContent =
    `used   ${Math.round(lib.watch.usedMs / 1000)}s\n` +
    `left   ${Math.round(runtime.timer.remainingMs / 1000)}s\n` +
    `limit  ${lib.settings.dailyLimitMinutes}m +${Math.round(lib.watch.bonusMs / 60000)}m\n` +
    `day    ${lib.watch.day}\n` +
    `player ${runtime.player ? "open" : "—"}`;
}

/* ---------------- Boot ---------------- */

function boot() {
  resetDayIfNeeded();
  document.title = appName();
  buildTimer();
  buildIdle();
  mountHud();
  history.replaceState({ depth: 0 }, "");

  if (requireSetup()) {
    suspendIdle(true);
    renderSetupWizard({
      onComplete: () => {
        suspendIdle(false);
        document.title = appName();
        renderHomeView();
        toast("Setup complete — add videos in the Parent area.");
      },
    });
    return;
  }

  renderHomeView();
  runtime.ready = true;

  if (runtime.timer.isExhausted) showTimeUp();

  window.setInterval(() => {
    if (runtime.timer.checkDay()) {
      runtime.timer.resetLimitFlag();
      if (runtime.lock === "timeup") { runtime.lock = null; clearLock(); }
      updateHud();
    }
  }, 30000);

  startTabGuard();
}

document.addEventListener("visibilitychange", () => updateHud());

// Offline app shell. Registered after load so it never delays first paint, and
// silently skipped when unavailable (insecure origins, private windows).
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}

boot();
