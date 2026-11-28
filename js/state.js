export const SCHEMA_VERSION = 1;
const STORAGE_KEY = "kva.library.v1";

export function todayLocal(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function uid(prefix = "") {
  const rand = Math.random().toString(36).slice(2, 9);
  const stamp = Date.now().toString(36).slice(-4);
  return `${prefix}${stamp}${rand}`;
}

function defaults() {
  return {
    version: SCHEMA_VERSION,
    auth: null,
    settings: {
      appName: "Pebble",
      dailyLimitMinutes: 30,
      idleLockMinutes: 10,
      warnAtMinutes: [5, 1],
      holdToResumeMs: 1500,
    },
    shelves: [],
    watch: { day: todayLocal(), usedMs: 0, bonusMs: 0, warned: [] },
    ui: { lastShelfId: null },
  };
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function normalizeLibrary(raw) {
  const base = defaults();
  if (!isPlainObject(raw)) return base;

  const merged = { ...base, ...clone(raw) };
  merged.version = SCHEMA_VERSION;

  merged.settings = {
    ...base.settings,
    ...(isPlainObject(raw.settings) ? raw.settings : {}),
  };
  merged.settings.appName = String(merged.settings.appName || "").trim().slice(0, 40) || "Pebble";
  merged.settings.dailyLimitMinutes = clampNumber(merged.settings.dailyLimitMinutes, 5, 180, 30);
  merged.settings.idleLockMinutes = clampNumber(merged.settings.idleLockMinutes, 0, 60, 10);
  merged.settings.holdToResumeMs = clampNumber(merged.settings.holdToResumeMs, 500, 5000, 1500);
  if (!Array.isArray(merged.settings.warnAtMinutes)) merged.settings.warnAtMinutes = [5, 1];

  merged.watch = { ...base.watch, ...(isPlainObject(raw.watch) ? raw.watch : {}) };
  merged.watch.usedMs = Math.max(0, Number(merged.watch.usedMs) || 0);
  merged.watch.bonusMs = Math.max(0, Number(merged.watch.bonusMs) || 0);
  if (!Array.isArray(merged.watch.warned)) merged.watch.warned = [];
  if (typeof merged.watch.day !== "string") merged.watch.day = todayLocal();

  merged.ui = { ...base.ui, ...(isPlainObject(raw.ui) ? raw.ui : {}) };

  merged.shelves = Array.isArray(raw.shelves)
    ? raw.shelves.filter(isPlainObject).map((shelf) => normalizeShelf(shelf)).filter(Boolean)
    : [];

  merged.auth = isPlainObject(raw.auth) ? raw.auth : null;
  return merged;
}

function normalizeShelf(shelf) {
  const kind = ["channel", "videos", "playlist"].includes(shelf.kind) ? shelf.kind : "videos";
  const items = Array.isArray(shelf.items)
    ? shelf.items.filter(isPlainObject).map((item) => ({
        id: String(item.id || ""),
        title: String(item.title || "Video").slice(0, 200),
        addedAt: Number(item.addedAt) || Date.now(),
      })).filter((item) => item.id)
    : [];
  const playlistId = typeof shelf.playlistId === "string" && shelf.playlistId ? shelf.playlistId : null;
  // A playlist shelf is "expanded" once its videos have been looked up, so the
  // shelf can show real thumbnails and play videos one at a time.
  const expanded = kind === "playlist" && Boolean(shelf.expanded) && items.length > 0;
  return {
    id: typeof shelf.id === "string" && shelf.id ? shelf.id : uid("s_"),
    kind,
    title: typeof shelf.title === "string" ? shelf.title.slice(0, 120) : "Shelf",
    sourceUrl: typeof shelf.sourceUrl === "string" ? shelf.sourceUrl : null,
    playlistId,
    expanded,
    expandedAt: Number(shelf.expandedAt) || 0,
    items,
  };
}

function clampNumber(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

let library = null;
let saveTimer = null;

export function getLibrary() {
  if (!library) library = load();
  return library;
}

function load() {
  let raw = null;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    raw = stored ? JSON.parse(stored) : null;
  } catch (error) {
    console.warn("[kva] could not read library, starting fresh", error);
    raw = null;
  }
  const normalized = normalizeLibrary(raw);
  return normalized.version === SCHEMA_VERSION ? normalized : normalizeLibrary(normalized);
}

export function save({ immediate = false } = {}) {
  if (!library) return;
  const write = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(library));
    } catch (error) {
      console.error("[kva] failed to save library", error);
    }
  };
  if (immediate) {
    window.clearTimeout(saveTimer);
    saveTimer = null;
    write();
    return;
  }
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => { saveTimer = null; write(); }, 250);
}

export function replaceLibrary(next) {
  library = normalizeLibrary(next);
  save({ immediate: true });
  return library;
}

export function resetLibrary() {
  library = defaults();
  save({ immediate: true });
  return library;
}

/**
 * Store the videos found inside a playlist and mark the shelf expanded, so it
 * displays as normal cards with thumbnails instead of one playlist tile.
 */
export function applyPlaylistVideos(shelfId, videos, mode = "replace") {
  const lib = getLibrary();
  const shelf = lib.shelves.find((entry) => entry.id === shelfId);
  if (!shelf) return null;

  const fetched = videos
    .filter((video) => video && video.id)
    .map((video) => ({ id: video.id, title: String(video.title || video.id).slice(0, 200), addedAt: Date.now() }));

  if (mode === "merge") {
    const byId = new Map(fetched.map((item) => [item.id, item]));
    for (const existing of shelf.items) {
      if (!byId.has(existing.id)) byId.set(existing.id, existing);
    }
    shelf.items = [...byId.values()];
  } else {
    shelf.items = fetched;
  }

  shelf.expanded = true;
  shelf.expandedAt = Date.now();
  save({ immediate: true });
  return shelf;
}

export function resetDayIfNeeded() {
  const lib = getLibrary();
  const today = todayLocal();
  if (lib.watch.day === today) return false;
  lib.watch.day = today;
  lib.watch.usedMs = 0;
  lib.watch.bonusMs = 0;
  lib.watch.warned = [];
  save();
  return true;
}

export function appName() {
  return getLibrary().settings.appName || "Pebble";
}

export function dailyBudgetMs() {
  const lib = getLibrary();
  return lib.settings.dailyLimitMinutes * 60000 + lib.watch.bonusMs;
}

export function remainingMs() {
  return Math.max(0, dailyBudgetMs() - getLibrary().watch.usedMs);
}

export const storage = {
  key: STORAGE_KEY,
  get raw() {
    return localStorage.getItem(STORAGE_KEY);
  },
};
