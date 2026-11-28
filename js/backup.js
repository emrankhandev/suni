import { normalizeLibrary, SCHEMA_VERSION } from "./state.js";

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_ITEMS_PER_SHELF = 500;
const MAX_SHELVES = 200;

export function buildExport(library) {
  return JSON.stringify(
    {
      app: "kid-video-app",
      version: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      library: {
        version: library.version,
        settings: library.settings,
        shelves: library.shelves,
      },
    },
    null,
    2
  );
}

export function exportFilename(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `kid-video-library-${y}-${m}-${d}.json`;
}

export function downloadJson(text, filename) {
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function validateImport(text) {
  const errors = [];
  const warnings = [];

  if (typeof text !== "string" || !text.trim()) {
    return { ok: false, errors: ["The file is empty."], warnings };
  }
  if (text.length > MAX_BYTES) {
    return { ok: false, errors: ["That file is larger than 2 MB."], warnings };
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, errors: ["That is not valid JSON."], warnings };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, errors: ["The file does not contain a library object."], warnings };
  }

  const payload = parsed.library && typeof parsed.library === "object" ? parsed.library : parsed;

  if (!Array.isArray(payload.shelves)) {
    return { ok: false, errors: ["The file is missing a shelves list."], warnings };
  }
  if (payload.shelves.length > MAX_SHELVES) {
    return { ok: false, errors: [`Too many shelves (limit ${MAX_SHELVES}).`], warnings };
  }

  for (const shelf of payload.shelves) {
    if (!shelf || typeof shelf !== "object") { errors.push("A shelf entry is malformed."); continue; }
    if (Array.isArray(shelf.items) && shelf.items.length > MAX_ITEMS_PER_SHELF) {
      errors.push(`Shelf "${shelf.title || "untitled"}" has more than ${MAX_ITEMS_PER_SHELF} videos.`);
    }
  }

  if (errors.length) return { ok: false, errors, warnings };

  const sanitized = normalizeLibrary({
    version: SCHEMA_VERSION,
    settings: payload.settings,
    shelves: payload.shelves,
  });

  const videoCount = sanitized.shelves.reduce((sum, shelf) => sum + shelf.items.length, 0);
  if (!sanitized.shelves.length) warnings.push("The file contains no shelves.");
  if (payload.auth) warnings.push("The file contains a password record; it is only restored if you ask for it.");

  return {
    ok: true,
    data: sanitized,
    auth: payload.auth && typeof payload.auth === "object" ? payload.auth : null,
    counts: { shelves: sanitized.shelves.length, videos: videoCount },
    warnings,
  };
}

export function mergeLibraries(current, incoming) {
  const byId = new Map(current.shelves.map((shelf) => [shelf.id, { ...shelf, items: [...shelf.items] }]));
  let addedShelves = 0;
  let addedVideos = 0;

  for (const shelf of incoming.shelves) {
    const existing = byId.get(shelf.id);
    if (!existing) {
      byId.set(shelf.id, shelf);
      addedShelves += 1;
      addedVideos += shelf.items.length;
      continue;
    }
    const seen = new Set(existing.items.map((item) => item.id));
    for (const item of shelf.items) {
      if (seen.has(item.id)) continue;
      existing.items.push(item);
      seen.add(item.id);
      addedVideos += 1;
    }
  }

  return {
    library: { ...current, shelves: [...byId.values()] },
    addedShelves,
    addedVideos,
  };
}
