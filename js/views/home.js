import { el, ICONS, svg } from "../dom.js";
import { thumbUrl, isVideoId } from "../youtube.js";
import { getLibrary, applyPlaylistVideos, save } from "../state.js";
import { videoCard, emptyState } from "./cards.js";
import { mountDrawer } from "./drawer.js";

function videoEntry(shelf, item, index) {
  return {
    shelfId: shelf.id,
    itemId: item.id,
    title: item.title,
    thumb: thumbUrl(item.id),
    index,
  };
}

function playlistEntry(shelf) {
  // Use the first video's still as cover art when the playlist has been looked up.
  const cover = shelf.expanded && shelf.items.length ? thumbUrl(shelf.items[0].id) : null;
  const count = shelf.expanded ? shelf.items.length : 0;
  return {
    shelfId: shelf.id,
    itemId: null,
    isPlaylist: true,
    marker: cover ? null : "playlist",
    title: shelf.title,
    thumb: cover,
    playlistCount: count || null,
    index: 0,
  };
}

function isRendered(shelf) {
  if (shelf.kind === "playlist") return Boolean(shelf.playlistId) || shelf.items.length > 0;
  return shelf.items.length > 0;
}

/** Normalise text for forgiving local matching (case, accents, emoji noise). */
function normalize(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Search the approved library only. Every result is a shelf item the parent
 * already added, so this can never surface anything outside the library.
 */
export function searchLibrary(library, query) {
  const terms = normalize(query).split(" ").filter(Boolean);
  if (!terms.length) return [];
  const results = [];

  for (const shelf of library.shelves) {
    if (shelf.kind === "playlist" && !shelf.expanded) {
      const haystack = normalize(`${shelf.title} playlist`);
      if (terms.every((term) => haystack.includes(term))) {
        results.push({ type: "playlist", shelf, entry: playlistEntry(shelf) });
      }
      continue;
    }
    for (const item of shelf.items) {
      const haystack = normalize(`${item.title} ${shelf.title}`);
      if (terms.every((term) => haystack.includes(term))) {
        results.push({
          type: "video",
          shelf,
          entry: { ...videoEntry(shelf, item, 0), shelfTitle: shelf.title },
        });
      }
    }
  }
  return results;
}

export function renderHome({ library, onOpenVideo, onOpenPlaylist, onSeeAll, onOpenParent, onAddContent, onOpenShelf, searchQuery = "" }) {
  const app = document.getElementById("app");
  app.replaceChildren();

  const drawer = mountDrawer({
    library,
    onHome: () => {},
    onOpenShelf: (shelfId) => onOpenShelf?.(shelfId),
  });
  const searchInput = el("input.search-input", {
    type: "search",
    placeholder: "Search",
    value: searchQuery,
    "aria-label": "Search videos in your library",
    autocomplete: "off",
    enterkeyhint: "search",
  });

  const clearBtn = el("button.search-clear", {
    type: "button",
    "aria-label": "Clear search",
    hidden: !searchQuery,
    onClick: () => {
      searchInput.value = "";
      applySearch("");
      searchInput.focus();
    },
  }, "×");

  const searchBar = el("form.search-bar", {
    role: "search",
    onSubmit: (event) => {
      event.preventDefault();
      applySearch(searchInput.value);
    },
  },
    searchInput,
    clearBtn,
    el("button.search-submit", { type: "submit", "aria-label": "Search" }, svg(ICONS.search))
  );

  // On phones the field collapses to an icon; tapping it expands the bar.
  const isCompact = () => window.matchMedia("(max-width: 560px)").matches;
  function expandSearch() {
    if (!isCompact()) return;
    searchBar.classList.add("expanded");
    window.setTimeout(() => searchInput.focus({ preventScroll: true }), 30);
  }
  function collapseSearch() {
    searchBar.classList.remove("expanded");
  }

  searchBar.querySelector(".search-submit").addEventListener("click", (event) => {
    if (isCompact() && !searchBar.classList.contains("expanded")) {
      event.preventDefault();
      expandSearch();
    }
  });
  searchInput.addEventListener("blur", () => {
    if (isCompact() && !searchInput.value.trim()) collapseSearch();
  });
  document.addEventListener("click", (event) => {
    if (!isCompact() || !searchBar.classList.contains("expanded")) return;
    if (!searchBar.contains(event.target)) collapseSearch();
  });

  app.appendChild(
    el("header.home-header",
      drawer.trigger,
      el("div.brand", el("div.brand-mark", svg(ICONS.play)), el("span", { text: library.settings.appName || "Pebble" })),
      el("div.header-right", searchBar, el("button.parent-btn", { type: "button", text: "Parent", onClick: onOpenParent }))
    )
  );

  const resultsHost = el("div.search-results", { hidden: true });
  app.appendChild(resultsHost);

  const shelvesHost = el("div");
  app.appendChild(shelvesHost);

  function applySearch(raw) {
    const query = String(raw || "").trim();
    clearBtn.hidden = !query;
    if (!query) {
      resultsHost.hidden = true;
      resultsHost.replaceChildren();
      shelvesHost.hidden = false;
      return;
    }

    const results = searchLibrary(library, query);
    shelvesHost.hidden = true;
    resultsHost.hidden = false;
    resultsHost.replaceChildren();

    if (!results.length) {
      resultsHost.appendChild(
        emptyState(`No videos in your library match “${query}”.`, "🔍")
      );
      return;
    }

    resultsHost.appendChild(
      el("div.shelf-head",
        el("h2.shelf-title", { text: "Results" }, el("span.shelf-count", { text: String(results.length) }))
      )
    );

    const grid = el("div.grid");
    for (const result of results) {
      if (result.type === "playlist") {
        grid.appendChild(
          videoCard(
            { ...result.entry, onClick: () => onOpenPlaylist(result.shelf.id) },
            onOpenVideo
          )
        );
      } else {
        grid.appendChild(videoCard(result.entry, onOpenVideo));
      }
    }
    resultsHost.appendChild(grid);
  }

  // Live filtering, kept cheap with a small debounce.
  let timer = null;
  searchInput.addEventListener("input", () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => applySearch(searchInput.value), 150);
  });

  const shelves = library.shelves.filter(isRendered);
  if (!shelves.length) {
    shelvesHost.appendChild(
      emptyState(
        "No videos yet.",
        el("button.empty-upload", {
          type: "button",
          "aria-label": "Add content in the parent area",
          title: "Add content in the parent area",
          onClick: () => onAddContent?.(),
        }, svg(ICONS.upload)),
        "A grown-up can add them: open the Parent area, create a shelf under Shelves, then paste video links in Add content."
      )
    );
    return;
  }

  for (const shelf of shelves) {
    const isPlaylistShelf = shelf.kind === "playlist";
    const expandedPlaylist = isPlaylistShelf && shelf.expanded;
    const section = el("section.shelf");
    section.appendChild(
      el("div.shelf-head",
        el("h2.shelf-title", { text: shelf.title },
          isPlaylistShelf && !expandedPlaylist ? null : el("span.shelf-count", { text: String(shelf.items.length) })
        ),
        (isPlaylistShelf ? expandedPlaylist : shelf.items.length > 3)
          ? el("button.shelf-seeall", {
              type: "button",
              text: "See all",
              "aria-label": `See all ${shelf.title}`,
              onClick: () => (expandedPlaylist ? onOpenPlaylist(shelf.id) : onSeeAll(shelf.id)),
            })
          : null
      )
    );

    const row = el("div.row");
    if (isPlaylistShelf && !shelf.expanded) {
      // Not looked up yet: one tile, clicking it opens the playlist.
      row.appendChild(videoCard({ ...playlistEntry(shelf), onClick: () => onOpenPlaylist(shelf.id) }, onOpenVideo));
      section.appendChild(row);
      shelvesHost.appendChild(section);
      continue;
    }

    // Expanded playlist: all its videos in one scrolling row, like any shelf.
    shelf.items.forEach((item, index) => {
      row.appendChild(videoCard(videoEntry(shelf, item, index), onOpenVideo));
    });
    section.appendChild(row);
    shelvesHost.appendChild(section);
  }

  if (searchQuery) applySearch(searchQuery);
}

/** Shared header for the shelf grid and playlist views. */
function subHeader({ library, shelfId, title, onOpenShelf, onBack, trailing = null }) {
  const drawer = mountDrawer({
    library,
    activeShelfId: shelfId,
    onHome: () => onBack(),
    onOpenShelf: (id) => onOpenShelf?.(id),
  });

  return el("div.grid-head",
    el("button.icon-btn", { type: "button", "aria-label": "Back", onClick: onBack }, svg(ICONS.back)),
    el("h1", { text: title }),
    el("div.subhead-spacer"),
    trailing
  );
}

export function renderShelfGrid({ shelf, library, onOpenVideo, onOpenShelf, onBack }) {
  const app = document.getElementById("app");
  app.replaceChildren();

  app.appendChild(
    subHeader({ library, shelfId: shelf.id, title: shelf.title, onOpenShelf, onBack })
  );

  if (!shelf.items.length) {
    app.appendChild(emptyState("This shelf is empty.", "📭"));
    return;
  }

  const grid = el("div.grid");
  shelf.items.forEach((item, index) => {
    grid.appendChild(videoCard(videoEntry(shelf, item, index), onOpenVideo));
  });
  app.appendChild(grid);
}

/**
 * Kid-facing playlist screen: the videos inside a playlist, as a normal grid.
 * If the playlist has never been looked up, it fetches the list automatically
 * and offers "Play the playlist" as a fallback when that lookup fails.
 */
export function renderPlaylistView({ shelf, library, onOpenVideo, onOpenShelf, onHideList, onBack }) {
  const app = document.getElementById("app");
  app.replaceChildren();

  app.appendChild(
    subHeader({ library, shelfId: shelf.id, title: shelf.title, onOpenShelf, onBack })
  );

  const body = el("div");
  app.appendChild(body);

  if (shelf.expanded && shelf.items.length) {
    renderGridInto(body, shelf, onOpenVideo);
    return;
  }

  if (!shelf.playlistId) {
    body.appendChild(emptyState("This playlist has no link yet.", "📋"));
    return;
  }

  const status = el("div.empty",
    el("div",
      el("div.empty-mark", { text: "⏳" }),
      el("p", { text: "Loading the videos in this playlist…" })
    )
  );
  body.appendChild(status);

  (async () => {
    const { fetchPlaylistVideos } = await import("../playlist.js");
    const result = await fetchPlaylistVideos(shelf.playlistId);
    if (!app.isConnected || !body.isConnected) return;
    if (result.ok) {
      applyPlaylistVideos(shelf.id, result.videos, "replace");
      const fresh = getLibrary().shelves.find((entry) => entry.id === shelf.id);
      if (!fresh) return;
      body.replaceChildren();
      if (result.title && fresh.title === "Playlist") {
        fresh.title = result.title.slice(0, 120);
        save();
      }
      renderGridInto(body, fresh, onOpenVideo);
      return;
    }

    body.replaceChildren(
      el("div.empty",
        el("div",
          el("div.empty-mark", { text: "📋" }),
          el("p", { text: "Couldn't load the video list right now." }),
          el("div", { style: { display: "flex", gap: "12px", justifyContent: "center", marginTop: "20px", flexWrap: "wrap" } },
            el("button.btn.btn-primary", {
              type: "button",
              text: "Play the playlist",
              onClick: () => onHideList?.(shelf.id),
            })
          )
        )
      )
    );
  })();
}

function renderGridInto(container, shelf, onOpenVideo) {
  if (!shelf.items.length) {
    container.appendChild(emptyState("This playlist appears to be empty.", "📋"));
    return;
  }
  const grid = el("div.grid");
  shelf.items.forEach((item, index) => {
    grid.appendChild(videoCard(videoEntry(shelf, item, index), onOpenVideo));
  });
  container.appendChild(grid);
}

/** Playable entries on a shelf, in display order, for the "Next" button. */
export function shelfEntries(library, shelfId) {
  const shelf = library.shelves.find((entry) => entry.id === shelfId);
  if (!shelf) return { shelf: null, entries: [] };

  // A collapsed playlist plays as one YouTube playlist; an expanded one is just
  // a list of approved videos and plays them individually.
  if (shelf.kind === "playlist" && !shelf.expanded) {
    return { shelf, entries: [playlistEntry(shelf)] };
  }

  const entries = shelf.items
    .filter((item) => isVideoId(item.id))
    .map((item) => ({ shelfId: shelf.id, itemId: item.id, title: item.title, thumb: thumbUrl(item.id) }));
  return { shelf, entries };
}
