const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const PLAYLIST_ID = /^[A-Za-z0-9_-]{10,64}$/;

export function isVideoId(value) {
  return typeof value === "string" && VIDEO_ID.test(value);
}

export function isPlaylistId(value) {
  return typeof value === "string" && PLAYLIST_ID.test(value);
}

export function thumbUrl(id, quality = "mqdefault") {
  if (!isVideoId(id)) return null;
  return `https://i.ytimg.com/vi/${id}/${quality}.jpg`;
}

function safeUrl(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return null;
  try {
    const withProtocol = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    return new URL(withProtocol);
  } catch {
    return null;
  }
}

function normalizeHost(host) {
  return host.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
}

/**
 * Parse a pasted YouTube URL into a library action.
 * Returns {kind:'video'|'playlist'|'channel', ...} or {kind:'error', reason}.
 */
export function parseYouTubeUrl(raw) {
  const url = safeUrl(raw);
  if (!url) return { kind: "error", reason: "That doesn't look like a link." };

  const host = normalizeHost(url.hostname);
  const path = url.pathname.replace(/\/+$/, "");
  const params = url.searchParams;

  if (host === "youtu.be") {
    const id = path.slice(1).split("/")[0];
    return isVideoId(id)
      ? { kind: "video", id }
      : { kind: "error", reason: "That youtu.be link has no video id." };
  }

  const isYouTube = host === "youtube.com" || host === "youtube-nocookie.com" || host === "music.youtube.com";
  if (!isYouTube) {
    return { kind: "error", reason: `Links must be from youtube.com (got ${url.hostname}).` };
  }

  if (path === "/shorts" || path.startsWith("/shorts/")) {
    return { kind: "error", reason: "Shorts can't be added. Use a regular video link." };
  }

  if (path === "/playlist" || path.startsWith("/playlist")) {
    const listId = params.get("list");
    return isPlaylistId(listId)
      ? { kind: "playlist", id: listId }
      : { kind: "error", reason: "That playlist link is missing a valid list id." };
  }

  if (path === "/watch") {
    const id = params.get("v");
    if (isVideoId(id)) return { kind: "video", id, hadPlaylistParam: Boolean(params.get("list")) };
    return { kind: "error", reason: "That watch link is missing a valid video id." };
  }

  if (path === "/embed" || path.startsWith("/embed/")) {
    const id = path.split("/")[2] || params.get("v");
    if (isVideoId(id)) return { kind: "video", id };
    if (isPlaylistId(params.get("list"))) return { kind: "playlist", id: params.get("list") };
    return { kind: "error", reason: "That embed link is missing a valid id." };
  }

  const channelMatch = path.match(/^\/(?:channel\/(UC[\w-]{20,})|@([\w.-]+)|c\/([\w.-]+)|user\/([\w.-]+))/);
  if (channelMatch) {
    return { kind: "channel", url: `https://www.youtube.com${path}`, handle: channelMatch[0] };
  }

  return { kind: "error", reason: "That YouTube link isn't a video, playlist, or channel." };
}

export function extractLinks(input) {
  const text = String(input || "");
  const matches = text.match(/https?:\/\/[^\s<>"']+|[a-z0-9-]+\.(?:youtube\.com|youtu\.be)\/[^\s<>"']+/gi);
  if (matches && matches.length) return matches;
  return text.split(/[\n,]+/).map((piece) => piece.trim()).filter(Boolean);
}

export function parseLinkBatch(input) {
  const tokens = extractLinks(input);
  const results = [];
  const seen = new Set();

  for (const token of tokens) {
    const trimmed = token.trim().replace(/[.,)]+$/, "");
    if (!trimmed) continue;
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    results.push({ input: trimmed, ...parseYouTubeUrl(trimmed) });
  }
  return results;
}

export function embedUrlFor(shelf, videoId, { origin } = {}) {
  const params = new URLSearchParams({
    autoplay: "1",
    rel: "0",
    modestbranding: "1",
    playsinline: "1",
    fs: "0",
    iv_load_policy: "3",
    disablekb: "1",
    enablejsapi: "1",
  });
  if (origin) params.set("origin", origin);

  if (shelf?.kind === "playlist" && isPlaylistId(shelf.playlistId)) {
    params.set("list", shelf.playlistId);
    return `https://www.youtube.com/embed/videoseries?${params}`;
  }
  return `https://www.youtube.com/embed/${videoId}?${params}`;
}

export async function fetchTitle(videoId, { timeoutMs = 3000 } = {}) {
  if (!isVideoId(videoId)) return null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const target = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${videoId}`
    )}&format=json`;
    const response = await fetch(target, { signal: controller.signal });
    if (!response.ok) return null;
    const data = await response.json();
    return typeof data.title === "string" ? data.title.slice(0, 200) : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}
