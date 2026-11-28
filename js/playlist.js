import { isVideoId, isPlaylistId, thumbUrl } from "./youtube.js";

/**
 * Public Invidious-compatible API bases, tried in order.
 *
 * These are third-party volunteer servers, not YouTube. They are only used when
 * a parent explicitly asks to look inside a playlist; nothing here runs
 * automatically and no key is required. Any of them can go down, so failures
 * must degrade to "use the playlist shelf as-is".
 */
export const PLAYLIST_API_BASES = [
  "https://yt.chocolatemoo53.com",
  "https://invidious.f5.si",
  "https://invidious.jing.rocks",
  "https://inv.nadeko.net",
  "https://yewtu.be",
];

function normalizeVideo(video) {
  const id = video?.videoId;
  if (!isVideoId(id)) return null;
  const title = typeof video.title === "string" && video.title.trim()
    ? video.title.trim().slice(0, 200)
    : id;
  return { id, title, thumb: thumbUrl(id) };
}

export function normalizePlaylistPayload(data) {
  if (!data || !Array.isArray(data.videos)) return null;
  const seen = new Set();
  const videos = [];
  for (const entry of data.videos) {
    const video = normalizeVideo(entry);
    if (!video || seen.has(video.id)) continue;
    seen.add(video.id);
    videos.push(video);
  }
  const title = typeof data.title === "string" ? data.title.trim() : "";
  return { title, videos };
}

/**
 * Fetch the videos inside a playlist.
 * Resolves { ok:true, title, videos, source } or { ok:false, errors[] }.
 * Never throws, never hangs longer than the timeout budget.
 */
export async function fetchPlaylistVideos(playlistId, {
  bases = PLAYLIST_API_BASES,
  timeoutMs = 6000,
} = {}) {
  if (!isPlaylistId(playlistId)) {
    return { ok: false, errors: ["That playlist link has no valid list id."] };
  }

  const errors = [];

  for (const base of bases) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(`${base}/api/v1/playlists/${encodeURIComponent(playlistId)}`, {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      if (!response.ok) {
        errors.push(`${hostOf(base)}: HTTP ${response.status}`);
        continue;
      }

      const text = await response.text();
      if (!text.trim().startsWith("{")) {
        // Some instances answer with a bot-check HTML page instead of JSON.
        errors.push(`${hostOf(base)}: blocked`);
        continue;
      }

      let data;
      try {
        data = JSON.parse(text);
      } catch {
        errors.push(`${hostOf(base)}: bad JSON`);
        continue;
      }

      const normalized = normalizePlaylistPayload(data);
      if (!normalized) {
        errors.push(`${hostOf(base)}: unexpected payload`);
        continue;
      }
      if (!normalized.videos.length) {
        errors.push(`${hostOf(base)}: playlist reports no videos`);
        continue;
      }

      return { ok: true, ...normalized, source: base };
    } catch (error) {
      errors.push(`${hostOf(base)}: ${error.name === "AbortError" ? "timed out" : "unreachable"}`);
    } finally {
      window.clearTimeout(timer);
    }
  }

  return { ok: false, errors };
}

function hostOf(base) {
  try {
    return new URL(base).hostname;
  } catch {
    return base;
  }
}
