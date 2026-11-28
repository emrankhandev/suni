export function thumbnailNode(item, { badge = null, count = null } = {}) {
  const wrap = document.createElement("div");
  wrap.className = "thumb";

  if (item.thumb) {
    const img = document.createElement("img");
    img.className = "thumb-img";
    img.loading = "lazy";
    img.decoding = "async";
    img.alt = "";
    img.src = item.thumb;
    wrap.appendChild(img);
    const fallback = document.createElement("div");
    fallback.className = "thumb-fallback";
    fallback.hidden = true;
    fallback.textContent = initialOf(item);
    wrap.appendChild(fallback);
    img.addEventListener("error", () => {
      img.remove();
      fallback.hidden = false;
    });
  } else {
    wrap.appendChild(placeholderNode(item));
  }

  const play = document.createElement("div");
  play.className = "thumb-play";
  play.innerHTML = '<span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg></span>';
  wrap.appendChild(play);

  if (badge) {
    const pill = document.createElement("span");
    pill.className = "thumb-badge";
    pill.textContent = badge;
    wrap.appendChild(pill);
  }

  if (Number.isFinite(count) && count > 0) {
    const countPill = document.createElement("span");
    countPill.className = "thumb-count";
    countPill.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h11v2H4zm0 5h11v2H4zm0 5h7v2H4zm13-7v8l6-4z"/></svg>';
    const label = document.createElement("span");
    label.textContent = `${count} video${count === 1 ? "" : "s"}`;
    countPill.appendChild(label);
    wrap.appendChild(countPill);
  }

  return wrap;
}

function initialOf(item) {
  return (item.title || item.id || "?").trim().charAt(0).toUpperCase() || "?";
}

/** Large, deliberate-looking tile for entries with no still image. */
function placeholderNode(item) {
  const box = document.createElement("div");
  box.className = "thumb-empty";
  if (item.marker === "playlist") {
    box.classList.add("thumb-empty-playlist");
    const icon = document.createElement("div");
    icon.className = "thumb-empty-icon";
    icon.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h11v2H4zM4 11h11v2H4zM4 16h7v2H4zM17 9v8l6-4z"/></svg>';
    const label = document.createElement("div");
    label.className = "thumb-empty-label";
    label.textContent = "Playlist";
    box.append(icon, label);
  } else {
    box.classList.add("thumb-empty-letter");
    const letter = document.createElement("div");
    letter.className = "thumb-empty-letter-char";
    letter.textContent = initialOf(item);
    box.appendChild(letter);
  }
  return box;
}

export function videoCard(entry, onOpen) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "card";
  if (entry.isPlaylist) button.classList.add("card-playlist");
  button.setAttribute("aria-label", entry.title || "Video");
  button.addEventListener("click", () => (entry.onClick ? entry.onClick() : onOpen(entry)));

  button.appendChild(
    thumbnailNode({ ...entry, thumb: entry.thumb }, { badge: entry.badge, count: entry.playlistCount })
  );

  const title = document.createElement("div");
  title.className = "card-title";
  title.textContent = entry.title || "Video";
  button.appendChild(title);

  if (entry.isPlaylist) {
    const kind = document.createElement("div");
    kind.className = "card-subtitle";
    kind.textContent = "Playlist";
    button.appendChild(kind);

    const action = document.createElement("div");
    action.className = "card-action";
    action.textContent = "View full playlist";
    button.appendChild(action);
  }

  return button;
}

/**
 * Empty-state panel. `marker` may be an emoji string or a Node (e.g. an SVG
 * icon); `hint` adds a quieter second line of direction underneath.
 */
export function emptyState(message, marker = "🎬", hint = null) {
  const box = document.createElement("div");
  box.className = "empty";
  const inner = document.createElement("div");
  const mark = document.createElement("div");
  mark.className = "empty-mark";
  if (marker instanceof Node) mark.appendChild(marker);
  else mark.textContent = marker;
  const text = document.createElement("p");
  text.textContent = message;
  inner.append(mark, text);
  if (hint) {
    const sub = document.createElement("p");
    sub.className = "empty-hint";
    sub.textContent = hint;
    inner.appendChild(sub);
  }
  box.appendChild(inner);
  return box;
}
