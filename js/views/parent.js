import { el, ICONS, svg, toast, confirmDialog, openModal, throttle } from "../dom.js";
import { getLibrary, save, uid, todayLocal, applyPlaylistVideos } from "../state.js";
import { setPassword, verifyPassword, hasPassword } from "../auth.js";
import { parseLinkBatch, thumbUrl, fetchTitle, isVideoId } from "../youtube.js";
import { buildExport, exportFilename, downloadJson, validateImport, mergeLibraries } from "../backup.js";

const TABS = [
  { id: "time", label: "Time" },
  { id: "shelves", label: "Shelves" },
  { id: "add", label: "Add content" },
  { id: "security", label: "Security" },
  { id: "backup", label: "Backup" },
];

export function openParentPanel({ onExit, initialTab = "time" }) {
  const host = document.getElementById("modal-root");
  const state = { tab: initialTab, expandedShelf: null, showAddTo: null };
  const previousFocus = document.activeElement;

  const container = el("div.parent", {
    role: "dialog",
    "aria-modal": "true",
    "aria-label": "Parent area",
    tabindex: "-1",
  });
  host.appendChild(container);

  function focusables() {
    return [...container.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )].filter((node) => node.offsetParent !== null || node === document.activeElement);
  }

  // Esc closes; Tab stays inside the panel.
  function onKey(event) {
    if (event.key === "Escape") { event.preventDefault(); close(); return; }
    if (event.key !== "Tab") return;
    const items = focusables();
    if (!items.length) { event.preventDefault(); container.focus({ preventScroll: true }); return; }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === container)) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && (active === last || active === container)) { event.preventDefault(); first.focus(); }
  }

  function close() {
    document.removeEventListener("keydown", onKey, true);
    container.remove();
    if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
    onExit?.();
  }

  document.addEventListener("keydown", onKey, true);

  function render() {
    const lib = getLibrary();
    // Remember where focus was so a re-render does not dump it on the body.
    const active = document.activeElement;
    const focusKey = active && container.contains(active)
      ? (active.id || active.getAttribute("aria-label") || active.textContent?.trim())
      : null;

    container.replaceChildren();

    container.appendChild(
      el("header.parent-header",
        el("button.icon-btn", { type: "button", "aria-label": "Back to library", onClick: close }, svg(ICONS.back)),
        el("h1", { text: "Parent area" }),
        el("div.spacer"),
        el("button.btn.btn-primary.btn-sm", { type: "button", text: "Save", onClick: close })
      )
    );

    const tabs = el("div.tabs", { role: "tablist", "aria-label": "Parent settings" });
    const tabButtons = [];
    for (const tab of TABS) {
      const isActive = state.tab === tab.id;
      const button = el("button.tab", {
        type: "button",
        role: "tab",
        id: `tab-${tab.id}`,
        "aria-controls": `panel-${tab.id}`,
        class: isActive ? "active" : null,
        "aria-selected": isActive ? "true" : "false",
        // Roving tabindex: only the active tab is a tab stop.
        tabindex: isActive ? "0" : "-1",
        text: tab.label,
        onClick: () => { state.tab = tab.id; render(); },
      });
      tabButtons.push(button);
      tabs.appendChild(button);
    }

    // Arrow keys and Home/End move between tabs, as a tablist should.
    tabs.addEventListener("keydown", (event) => {
      const index = tabButtons.indexOf(document.activeElement);
      if (index < 0) return;
      let next = null;
      if (event.key === "ArrowRight") next = (index + 1) % tabButtons.length;
      else if (event.key === "ArrowLeft") next = (index - 1 + tabButtons.length) % tabButtons.length;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = tabButtons.length - 1;
      if (next === null) return;
      event.preventDefault();
      const id = TABS[next].id;
      state.tab = id;
      render();
      container.querySelector(`#tab-${id}`)?.focus({ preventScroll: true });
    });

    container.appendChild(tabs);

    const panel = el("div.panel", {
      id: `panel-${state.tab}`,
      role: "tabpanel",
      "aria-labelledby": `tab-${state.tab}`,
      tabindex: "0",
    });
    if (state.tab === "time") panel.appendChild(renderTimePanel(render));
    if (state.tab === "shelves") panel.appendChild(renderShelvesPanel(state, render));
    if (state.tab === "add") panel.appendChild(renderAddPanel(state, render));
    if (state.tab === "security") panel.appendChild(renderSecurityPanel(render, close));
    if (state.tab === "backup") panel.appendChild(renderBackupPanel(render));
    container.appendChild(panel);
    container.appendChild(renderCredit());

    if (focusKey) {
      const match = [...container.querySelectorAll("button, [href], input, select, textarea, [tabindex]")]
        .find((node) => (node.id || node.getAttribute("aria-label") || node.textContent?.trim()) === focusKey);
      (match || container).focus?.({ preventScroll: true });
    }
  }

  render();
  // Focus the dialog itself, not a control: the user has not touched the tabs
  // yet, so drawing a focus ring on one looks like a selection they did not make.
  container.focus({ preventScroll: true });
  return { close, render };
}

function renderCredit() {
  return el("div.parent-credit",
    el("a.parent-credit-link", {
      href: "https://emrankhan.dev/",
      target: "_blank",
      rel: "noopener noreferrer",
      "aria-label": "Built with love by Emran Khan — emrankhan.dev",
    },
      el("span", { text: "Built with" }),
      svg(ICONS.heart),
      el("span", { text: "by" }),
      el("span.parent-credit-name", { text: "Emran Khan" })
    ),
    el("span.parent-slogan", { text: "Make your kid consumer to creator" })
  );
}

/* ---------------- Time ---------------- */

function renderTimePanel(rerender) {
  const lib = getLibrary();
  const used = lib.watch.usedMs;
  const bonus = lib.watch.bonusMs;
  const limit = lib.settings.dailyLimitMinutes;
  const budget = limit * 60000 + bonus;
  const remaining = Math.max(0, budget - used);
  const pct = budget ? Math.min(100, (used / budget) * 100) : 0;

  const section = el("div.panel-section");
  section.appendChild(el("h2", { text: "Today's time" }));
  section.appendChild(el("p.section-sub", { text: `Resets automatically the morning of ${nextDayLabel()}.` }));

  section.appendChild(
    el("div.stat-row",
      stat("Used today", formatMinutes(used)),
      stat("Remaining", formatMinutes(remaining)),
      stat("Daily limit", `${limit} min`)
    )
  );

  section.appendChild(el("div.progress", el("span", { style: { width: `${pct}%` } })));
  section.appendChild(el("p.field-hint", { text: bonus ? `Includes ${formatMinutes(bonus)} extra granted today.` : "No extra time granted today." }));

  const limitOutput = el("span", { text: `${limit} min` });
  const slider = el("input", {
    type: "range", min: "5", max: "180", step: "5", value: String(limit),
    onInput: (event) => { limitOutput.textContent = `${event.target.value} min`; },
    onChange: (event) => {
      const next = Number(event.target.value);
      getLibrary().settings.dailyLimitMinutes = next;
      save({ immediate: true });
      toast(`Daily limit set to ${next} minutes.`);
      rerender();
    },
  });

  section.appendChild(el("div.field", el("label", { text: "Daily limit" }), slider, el("div.field-hint", limitOutput)));

  section.appendChild(
    el("div.row-inline",
      el("button.btn", {
        type: "button", text: "+15 min today",
        onClick: () => {
          getLibrary().watch.bonusMs += 15 * 60000;
          save({ immediate: true });
          toast("15 extra minutes added for today.");
          rerender();
        },
      }),
      el("button.btn", {
        type: "button", text: "Reset today's usage",
        onClick: async () => {
          const ok = await confirmDialog({
            title: "Reset today's usage?",
            message: "The used time goes back to zero. Useful if you granted time and want a clean slate.",
            confirmLabel: "Reset",
            danger: false,
          });
          if (!ok) return;
          const lib2 = getLibrary();
          lib2.watch.usedMs = 0;
          lib2.watch.bonusMs = 0;
          lib2.watch.warned = [];
          lib2.watch.day = todayLocal();
          save({ immediate: true });
          toast("Today's usage reset.");
          rerender();
        },
      })
    )
  );

  return section;
}

function stat(label, value) {
  return el("div.stat", el("div.stat-label", { text: label }), el("div.stat-value", { text: value }));
}

function formatMinutes(ms) {
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${m}m`;
}

function nextDayLabel(date = new Date()) {
  const next = new Date(date.getTime() + 86400000);
  return next.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
}

/* ---------------- Shelves ---------------- */

function renderShelvesPanel(state, rerender) {
  const wrap = el("div");
  const lib = getLibrary();

  const header = el("div.panel-section",
    el("h2", { text: "Shelves" }),
    el("p.section-sub", { text: "Order is how they appear on the home screen. Nothing shows up here unless you add it." }),
    el("button.btn.btn-primary", {
      type: "button", text: "Add a shelf",
      onClick: () => addShelfDialog(rerender),
    })
  );
  wrap.appendChild(header);

  if (!lib.shelves.length) {
    wrap.appendChild(el("p.field-hint", { text: "No shelves yet." }));
    return wrap;
  }

  lib.shelves.forEach((shelf, index) => {
    const expanded = state.expandedShelf === shelf.id;
    const meta = shelf.kind === "playlist"
      ? (shelf.playlistId ? "Playlist link" : "Needs a playlist link")
      : `${shelf.items.length} video${shelf.items.length === 1 ? "" : "s"}`;

    const head = el("div.shelf-admin-head",
      el("div", { style: { flex: "1", minWidth: "0" } },
        el("div.shelf-admin-title", { text: shelf.title }),
        el("div.shelf-admin-meta", { text: meta })
      ),
      el("span.kind-pill", { text: shelf.kind === "videos" ? "videos" : shelf.kind }),
      el("button.btn.btn-sm", {
        type: "button", text: expanded ? "Close" : "Manage",
        onClick: () => { state.expandedShelf = expanded ? null : shelf.id; rerender(); },
      })
    );

    const box = el("div.shelf-admin", head);

    if (expanded) {
      const body = el("div.shelf-admin-body");

      body.appendChild(
        el("div.row-inline", { style: { marginBottom: "14px" } },
          el("button.btn.btn-sm", {
            type: "button", text: "Rename",
            onClick: () => renameShelfDialog(shelf, rerender),
          }),
          el("button.btn.btn-sm", { type: "button", text: "Move up", disabled: index === 0, onClick: () => moveShelf(index, -1, rerender) }, svg(ICONS.up)),
          el("button.btn.btn-sm", { type: "button", text: "Move down", disabled: index === lib.shelves.length - 1, onClick: () => moveShelf(index, 1, rerender) }, svg(ICONS.down)),
          el("div", { style: { flex: "1" } }),
          el("button.btn.btn-sm.btn-danger", {
            type: "button", text: "Delete shelf",
            onClick: () => deleteShelfDialog(shelf, rerender),
          })
        )
      );

      if (shelf.kind === "playlist") {
        const meta = shelf.expanded
          ? `Expanded — ${shelf.items.length} video${shelf.items.length === 1 ? "" : "s"} listed individually.`
          : shelf.playlistId
            ? "Plays the whole playlist in YouTube's player. Look inside to list the videos."
            : "This shelf has no playlist link yet.";
        body.appendChild(el("p.field-hint", { text: meta, style: { marginBottom: "12px" } }));
        if (shelf.sourceUrl) body.appendChild(el("div.mono", { text: shelf.sourceUrl, style: { marginBottom: "12px" } }));

        if (shelf.playlistId) {
          const status = el("div.field-hint", { style: { marginTop: "8px" } });
          const expandBtn = el("button.btn.btn-sm", {
            type: "button",
            text: shelf.expanded ? "Refresh videos" : "Show videos inside",
            onClick: async () => {
              expandBtn.disabled = true;
              status.textContent = "Looking up the playlist…";
              const { fetchPlaylistVideos } = await import("../playlist.js");
              const result = await fetchPlaylistVideos(shelf.playlistId);
              expandBtn.disabled = false;
              if (!result.ok) {
                status.textContent = `Couldn't read this playlist. ${result.errors.slice(0, 2).join("; ")}`;
                return;
              }
              const choice = await chooseExpansion(shelf, result);
              if (!choice) { status.textContent = ""; return; }
              applyExpansion(shelf, result, choice);
              rerender();
            },
          });

          body.appendChild(el("div.row-inline", expandBtn));

          if (shelf.expanded) {
            body.appendChild(
              el("button.btn.btn-sm.btn-ghost", {
                type: "button",
                text: "Collapse back to one playlist tile",
                style: { marginTop: "10px" },
                onClick: () => {
                  const target = getLibrary().shelves.find((entry) => entry.id === shelf.id);
                  if (!target) return;
                  target.expanded = false;
                  target.items = [{ id: `pl_${target.playlistId}`, title: target.title, addedAt: Date.now() }];
                  save({ immediate: true });
                  toast("Playlist collapsed.");
                  rerender();
                },
              })
            );
          }
          body.appendChild(status);
        }
      } else {
        if (shelf.sourceUrl) {
          body.appendChild(el("p.field-hint", { text: "Channel reference (not fetched automatically):" }));
          body.appendChild(el("div.mono", { text: shelf.sourceUrl, style: { marginBottom: "12px" } }));
        }

        if (!shelf.items.length) {
          body.appendChild(el("p.field-hint", { text: "No videos on this shelf yet." }));
        } else {
          const list = el("div.item-list");
          for (const item of shelf.items) {
            list.appendChild(renderItemRow(shelf, item, rerender));
          }
          body.appendChild(list);
        }

        body.appendChild(
          el("button.btn.btn-sm", {
            type: "button", text: "Add videos to this shelf",
            onClick: () => { state.tab = "add"; state.showAddTo = shelf.id; rerender(); },
          })
        );
      }

      box.appendChild(body);
    }

    wrap.appendChild(box);
  });

  return wrap;
}

function chooseExpansion(shelf, result) {
  return new Promise((resolve) => {
    const list = el("div.item-list", { style: { marginBottom: "6px" } });
    for (const video of result.videos.slice(0, 60)) {
      const thumbBox = el("div.item-thumb");
      const img = el("img", { src: video.thumb, alt: "", loading: "lazy" });
      img.addEventListener("error", () => img.remove());
      thumbBox.appendChild(img);
      list.appendChild(
        el("div.item-row",
          thumbBox,
          el("div", { style: { flex: "1", minWidth: "0" } },
            el("div.item-title", { text: video.title }),
            el("div.item-sub", { text: video.id })
          )
        )
      );
    }

    const note = el("div.notice", {
      text: `${result.videos.length} video${result.videos.length === 1 ? "" : "s"} found. They'll appear as separate cards with real thumbnails, and each one plays on its own.`,
    });

    const content = el("div", note, list,
      el("p.field-hint", { text: "Replace swaps this shelf's list for what's found now. Merge keeps any videos you removed that are still in the playlist." })
    );

    let settled = false;
    const handle = openModal({
      title: shelf.title,
      subtitle: result.title || "Playlist contents",
      content,
      wide: true,
      actions: [
        { label: "Cancel", onClick: (close) => { settled = true; close(); resolve(null); } },
        { label: "Merge", onClick: (close) => { settled = true; close(); resolve("merge"); } },
        { label: "Replace", variant: "primary", onClick: (close) => { settled = true; close(); resolve("replace"); } },
      ],
      onClose: () => { if (!settled) resolve(null); },
    });
  });
}

function applyExpansion(shelf, result, mode) {
  const applied = applyPlaylistVideos(shelf.id, result.videos, mode);
  if (!applied) return;
  toast(`${applied.items.length} video${applied.items.length === 1 ? "" : "s"} listed.`);
}

function renderItemRow(shelf, item, rerender) {
  const thumbBox = el("div.item-thumb");
  const fallback = el("div.thumb-fallback", { text: (item.title || "?").charAt(0).toUpperCase() });
  thumbBox.appendChild(fallback);
  const url = thumbUrl(item.id);
  if (url) {
    const img = el("img", { src: url, alt: "", loading: "lazy" });
    img.addEventListener("error", () => img.remove());
    thumbBox.appendChild(img);
  }

  return el("div.item-row",
    thumbBox,
    el("div", { style: { flex: "1", minWidth: "0" } },
      el("div.item-title", { text: item.title }),
      el("div.item-sub", { text: item.id })
    ),
    el("button.icon-btn", {
      type: "button", "aria-label": `Remove ${item.title}`,
      style: { width: "32px", height: "32px", background: "transparent", borderColor: "transparent" },
      onClick: () => {
        const lib = getLibrary();
        const target = lib.shelves.find((entry) => entry.id === shelf.id);
        if (!target) return;
        target.items = target.items.filter((entry) => entry.id !== item.id);
        save({ immediate: true });
        toast("Video removed.");
        rerender();
      },
    }, svg(ICONS.trash))
  );
}

function addShelfDialog(rerender) {
  const name = el("input.input", { type: "text", placeholder: "Shelf name", maxlength: "120" });
  const error = el("div.field-error");

  const form = el("form", {
    onSubmit: (event) => {
      event.preventDefault();
      error.textContent = "";
      const title = name.value.trim();
      if (!title) { error.textContent = "Give the shelf a name."; return; }

      const lib = getLibrary();
      lib.shelves.push({
        id: uid("s_"),
        kind: "videos",
        title,
        items: [],
        sourceUrl: null,
        playlistId: null,
      });
      save({ immediate: true });
      handle.close();
      toast(`Shelf "${title}" added.`);
      rerender();
    },
  },
    el("div.field", el("label", { text: "Name" }), name),
    el("p.field-hint", { text: "Playlists and channels get their own shelf automatically when you paste their link in Add content." }),
    error,
    el("div.modal-actions",
      el("button.btn.btn-ghost", { type: "button", text: "Cancel", onClick: () => handle.close() }),
      el("button.btn.btn-primary", { type: "submit", text: "Add shelf" })
    )
  );

  const handle = openModal({ title: "Add a shelf", content: form });
  window.setTimeout(() => name.focus(), 40);
}

function renameShelfDialog(shelf, rerender) {
  const input = el("input.input", { type: "text", value: shelf.title, maxlength: "120" });
  const form = el("form", {
    onSubmit: (event) => {
      event.preventDefault();
      const title = input.value.trim();
      if (!title) return;
      const target = getLibrary().shelves.find((entry) => entry.id === shelf.id);
      if (target) target.title = title;
      save({ immediate: true });
      handle.close();
      rerender();
    },
  },
    el("div.field", el("label", { text: "Shelf name" }), input),
    el("div.modal-actions",
      el("button.btn.btn-ghost", { type: "button", text: "Cancel", onClick: () => handle.close() }),
      el("button.btn.btn-primary", { type: "submit", text: "Save" })
    )
  );
  const handle = openModal({ title: "Rename shelf", content: form });
  window.setTimeout(() => { input.focus(); input.select(); }, 40);
}

function moveShelf(index, direction, rerender) {
  const lib = getLibrary();
  const target = index + direction;
  if (target < 0 || target >= lib.shelves.length) return;
  const [shelf] = lib.shelves.splice(index, 1);
  lib.shelves.splice(target, 0, shelf);
  save({ immediate: true });
  rerender();
}

async function deleteShelfDialog(shelf, rerender) {
  const ok = await confirmDialog({
    title: `Delete "${shelf.title}"?`,
    message: shelf.kind === "playlist"
      ? "This removes the playlist shelf."
      : `This removes the shelf and all ${shelf.items.length} video${shelf.items.length === 1 ? "" : "s"} on it.`,
    confirmLabel: "Delete",
  });
  if (!ok) return;
  const lib = getLibrary();
  lib.shelves = lib.shelves.filter((entry) => entry.id !== shelf.id);
  save({ immediate: true });
  toast("Shelf deleted.");
  rerender();
}

/* ---------------- Add content ---------------- */

function uniqueShelfTitle(lib, base) {
  const taken = new Set(lib.shelves.map((shelf) => shelf.title));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base} ${n}`)) n += 1;
  return `${base} ${n}`;
}

function renderAddPanel(state, rerender) {
  const lib = getLibrary();
  const wrap = el("div.panel-section");
  wrap.appendChild(el("h2", { text: "Add content" }));
  wrap.appendChild(el("p.section-sub", {
    text: "Paste YouTube links — videos, playlists, or channels. Videos join the shelf you pick; a playlist or channel link becomes a new shelf of its own. Nothing is added until you press the button.",
  }));

  const videoShelves = lib.shelves.filter((shelf) => shelf.kind !== "playlist");

  const select = el("select.select");
  for (const shelf of videoShelves) {
    select.appendChild(el("option", {
      value: shelf.id,
      text: `${shelf.title} (${shelf.items.length})`,
      selected: state.showAddTo === shelf.id,
    }));
  }
  if (!videoShelves.length) {
    select.appendChild(el("option", { value: "", text: "No video shelf yet" }));
    select.disabled = true;
  }

  const textarea = el("textarea.textarea", {
    placeholder: "https://www.youtube.com/watch?v=…\nhttps://youtu.be/…\nhttps://www.youtube.com/playlist?list=…\nhttps://www.youtube.com/@channel",
    spellcheck: "false",
  });

  const preview = el("div");
  const commitBtn = el("button.btn.btn-primary", { type: "button", text: "Add", disabled: true });

  const summary = el("div.field-hint");
  let planned = [];

  const runPreview = throttle(() => {
    preview.replaceChildren();
    planned = [];
    const rows = parseLinkBatch(textarea.value);
    if (!rows.length) {
      summary.textContent = "";
      commitBtn.disabled = true;
      return;
    }

    const lib2 = getLibrary();
    const shelf = lib2.shelves.find((entry) => entry.id === select.value);
    const existing = new Set(shelf ? shelf.items.map((item) => item.id) : []);
    const existingPlaylists = new Set(lib2.shelves.map((entry) => entry.playlistId).filter(Boolean));

    const table = el("table.preview-table");
    table.appendChild(
      el("thead", el("tr",
        el("th", { text: "" }),
        el("th", { text: "Link" }),
        el("th", { text: "Will do" })
      ))
    );
    const tbody = el("tbody");
    const seenInBatch = new Set();

    for (const row of rows) {
      const cellThumb = el("td.p-thumb-cell");
      const thumbBox = el("div.p-thumb");
      let statusText = "";
      let isBad = false;

      if (row.kind === "video" && isVideoId(row.id)) {
        if (!shelf) {
          statusText = "Make a video shelf first";
          isBad = true;
        } else if (seenInBatch.has(row.id)) {
          statusText = "Duplicate in this paste";
          isBad = true;
        } else if (existing.has(row.id)) {
          statusText = "Already on this shelf";
          isBad = true;
        } else {
          statusText = `Add to “${shelf.title}”`;
          seenInBatch.add(row.id);
          planned.push({ kind: "video", id: row.id, title: row.id });
          const img = el("img", { src: thumbUrl(row.id), alt: "", loading: "lazy" });
          img.addEventListener("error", () => img.remove());
          thumbBox.appendChild(img);
        }
      } else if (row.kind === "playlist") {
        if (seenInBatch.has(`pl:${row.id}`)) {
          statusText = "Duplicate in this paste";
          isBad = true;
        } else if (existingPlaylists.has(row.id)) {
          statusText = "This playlist is already a shelf";
          isBad = true;
        } else {
          statusText = "Create a playlist shelf";
          seenInBatch.add(`pl:${row.id}`);
          planned.push({ kind: "playlist", id: row.id, title: "Playlist", sourceUrl: row.input });
        }
      } else if (row.kind === "channel") {
        if (seenInBatch.has(`ch:${row.url}`)) {
          statusText = "Duplicate in this paste";
          isBad = true;
        } else {
          statusText = "Create a channel shelf (add its videos separately)";
          seenInBatch.add(`ch:${row.url}`);
          planned.push({ kind: "channel", url: row.url, title: "Channel" });
        }
      } else {
        statusText = row.reason || "Not a usable link";
        isBad = true;
      }

      cellThumb.appendChild(thumbBox);
      const label = row.kind === "video" ? row.id : (row.kind === "playlist" ? row.id : row.input);
      const titleCell = el("td", el("div.mono", { text: label }));

      tbody.appendChild(
        el("tr", { class: isBad ? null : null },
          cellThumb,
          titleCell,
          el("td", { text: statusText, style: isBad ? { color: "var(--muted)" } : null })
        )
      );
    }

    table.appendChild(tbody);
    preview.appendChild(table);

    const videoCount = planned.filter((p) => p.kind === "video").length;
    const playlistCount = planned.filter((p) => p.kind === "playlist").length;
    const channelCount = planned.filter((p) => p.kind === "channel").length;
    const parts = [];
    if (videoCount) parts.push(`${videoCount} video${videoCount === 1 ? "" : "s"}`);
    if (playlistCount) parts.push(`${playlistCount} playlist${playlistCount === 1 ? "" : "s"}`);
    if (channelCount) parts.push(`${channelCount} channel${channelCount === 1 ? "" : "s"}`);

    summary.textContent = parts.length ? `Ready: ${parts.join(", ")}` : "Nothing ready yet.";
    commitBtn.disabled = planned.length === 0;
    commitBtn.textContent = parts.length ? `Add ${parts.join(", ")}` : "Add";
  }, 220);

  textarea.addEventListener("input", runPreview);
  select.addEventListener("change", runPreview);

  commitBtn.addEventListener("click", async () => {
    if (!planned.length) return;

    const lib2 = getLibrary();
    const addedVideos = [];
    const newShelves = [];

    for (const plan of planned) {
      if (plan.kind === "video") {
        const shelf = lib2.shelves.find((entry) => entry.id === select.value);
        if (!shelf) continue;
        if (shelf.items.some((item) => item.id === plan.id)) continue;
        const item = { id: plan.id, title: plan.title, addedAt: Date.now() };
        shelf.items.push(item);
        addedVideos.push({ shelfId: shelf.id, item });
      } else if (plan.kind === "playlist") {
        const shelf = {
          id: uid("s_"),
          kind: "playlist",
          title: uniqueShelfTitle(lib2, "Playlist"),
          sourceUrl: plan.sourceUrl,
          playlistId: plan.id,
          items: [{ id: `pl_${plan.id}`, title: plan.title, addedAt: Date.now() }],
        };
        lib2.shelves.push(shelf);
        newShelves.push(shelf);
      } else if (plan.kind === "channel") {
        const shelf = {
          id: uid("s_"),
          kind: "channel",
          title: uniqueShelfTitle(lib2, "Channel"),
          sourceUrl: plan.url,
          playlistId: null,
          items: [],
        };
        lib2.shelves.push(shelf);
        newShelves.push(shelf);
      }
    }

    save({ immediate: true });
    textarea.value = "";
    planned = [];
    runPreview();

    const bits = [];
    if (addedVideos.length) bits.push(`${addedVideos.length} video${addedVideos.length === 1 ? "" : "s"}`);
    if (newShelves.length) bits.push(`${newShelves.length} shelf${newShelves.length === 1 ? "" : "ves"}`);
    toast(bits.length ? `Added ${bits.join(" and ")}.` : "Nothing new to add.");
    rerender();

    // Best-effort title fetch for newly added videos; failures leave the id as the label.
    let resolved = 0;
    for (const { item } of addedVideos) {
      const title = await fetchTitle(item.id);
      if (!title) continue;
      const live = getLibrary().shelves.flatMap((entry) => entry.items).find((entry) => entry.id === item.id);
      if (live && live.title === item.id) { live.title = title; resolved += 1; save(); }
    }
    if (resolved) toast(`Named ${resolved} video${resolved === 1 ? "" : "s"}.`);
  });

  wrap.appendChild(el("div.field", el("label", { text: "Add to shelf" }), select));
  wrap.appendChild(el("div.field", el("label", { text: "Video links" }), textarea));
  wrap.appendChild(preview);
  wrap.appendChild(el("div.row-inline", { style: { marginTop: "14px" } }, commitBtn, summary));

  window.setTimeout(runPreview, 30);
  return wrap;
}

/* ---------------- Security ---------------- */

function renderSecurityPanel(rerender, closeParent) {
  const lib = getLibrary();
  const wrap = el("div");

  const nameSection = el("div.panel-section");
  nameSection.appendChild(el("h2", { text: "App name" }));
  nameSection.appendChild(el("p.section-sub", { text: "Shows at the top of the app and in the browser tab." }));

  const nameInput = el("input.input", { type: "text", value: lib.settings.appName || "Pebble", maxlength: "40" });
  const nameError = el("div.field-error");
  nameSection.appendChild(
    el("form", {
      onSubmit: (event) => {
        event.preventDefault();
        nameError.textContent = "";
        const value = nameInput.value.trim().slice(0, 40);
        if (!value) { nameError.textContent = "Give the app a name."; return; }
        getLibrary().settings.appName = value;
        save({ immediate: true });
        document.title = value;
        toast(`App name set to "${value}".`);
      },
    },
      el("div.field", el("label", { text: "Name" }), nameInput),
      nameError,
      el("button.btn", { type: "submit", text: "Save name" })
    )
  );
  wrap.appendChild(nameSection);

  const idleSection = el("div.panel-section");
  idleSection.appendChild(el("h2", { text: "Idle lock" }));
  idleSection.appendChild(el("p.section-sub", { text: "Shows a screen she must press and hold to clear when the app sits unused. Never triggers while a video is playing." }));

  const idleOutput = el("span", { text: lib.settings.idleLockMinutes === 0 ? "Off" : `${lib.settings.idleLockMinutes} min` });
  const idleRange = el("input", {
    type: "range", min: "0", max: "60", step: "1", value: String(lib.settings.idleLockMinutes),
    onInput: (event) => {
      const value = Number(event.target.value);
      idleOutput.textContent = value === 0 ? "Off" : `${value} min`;
    },
    onChange: (event) => {
      const value = Number(event.target.value);
      getLibrary().settings.idleLockMinutes = value;
      save({ immediate: true });
      toast(value === 0 ? "Idle lock turned off." : `Idle lock set to ${value} minutes.`);
      rerender();
    },
  });
  idleSection.appendChild(el("div.field", el("label", { text: "Lock after" }), idleRange, el("div.field-hint", idleOutput)));
  wrap.appendChild(idleSection);

  const passSection = el("div.panel-section");
  passSection.appendChild(el("h2", { text: "Password" }));
  passSection.appendChild(el("p.section-sub", { text: hasPassword() ? "Used for the parent area and for unlocking when time is up." : "No password set yet." }));
  passSection.appendChild(
    el("button.btn", {
      type: "button",
      text: hasPassword() ? "Change password" : "Set password",
      onClick: () => changePasswordDialog(rerender),
    })
  );
  wrap.appendChild(passSection);

  const danger = el("div.panel-section");
  danger.appendChild(el("h2", { text: "Start over" }));
  danger.appendChild(el("p.section-sub", { text: "Erases the library, password, and today's time on this device. Export a backup first." }));
  danger.appendChild(
    el("button.btn.btn-danger", {
      type: "button", text: "Erase everything",
      onClick: async () => {
        const ok = await confirmDialog({
          title: "Erase everything?",
          message: "This deletes every shelf, video, the password, and the time record on this device. This cannot be undone.",
          confirmLabel: "Erase everything",
        });
        if (!ok) return;
        localStorage.removeItem("kva.library.v1");
        sessionStorage.clear();
        location.reload();
      },
    })
  );
  wrap.appendChild(danger);

  return wrap;
}

function changePasswordDialog(rerender) {
  const current = el("input.input", { type: "password", autocomplete: "current-password", placeholder: "Current password" });
  const next = el("input.input", { type: "password", autocomplete: "new-password", placeholder: "New password" });
  const confirm = el("input.input", { type: "password", autocomplete: "new-password", placeholder: "New password again" });
  const error = el("div.field-error");

  const currentField = hasPassword()
    ? el("div.field", el("label", { text: "Current password" }), current)
    : null;

  const form = el("form", {
    onSubmit: async (event) => {
      event.preventDefault();
      error.textContent = "";
      if (hasPassword()) {
        const check = await verifyPassword(current.value);
        if (!check.ok) { error.textContent = check.reason || "Current password is wrong."; return; }
      }
      if (next.value.length < 4) { error.textContent = "Use at least 4 characters."; return; }
      if (next.value !== confirm.value) { error.textContent = "The new passwords don't match."; return; }
      await setPassword(next.value);
      handle.close();
      toast("Password updated.");
      rerender();
    },
  },
    currentField,
    el("div.field", el("label", { text: "New password" }), next),
    el("div.field", el("label", { text: "Confirm new password" }), confirm),
    error,
    el("div.modal-actions",
      el("button.btn.btn-ghost", { type: "button", text: "Cancel", onClick: () => handle.close() }),
      el("button.btn.btn-primary", { type: "submit", text: "Save password" })
    )
  );

  const handle = openModal({ title: "Change password", content: form });
  window.setTimeout(() => (currentField ? current : next).focus(), 40);
}

/* ---------------- Backup ---------------- */

function renderBackupPanel(rerender) {
  const wrap = el("div");

  const exportSection = el("div.panel-section");
  exportSection.appendChild(el("h2", { text: "Export" }));
  exportSection.appendChild(el("p.section-sub", { text: "Downloads the shelves and videos as a JSON file. The password and today's time are not included." }));
  exportSection.appendChild(
    el("div.row-inline",
      el("button.btn.btn-primary", {
        type: "button", text: "Download backup",
        onClick: () => {
          const text = buildExport(getLibrary());
          downloadJson(text, exportFilename());
          toast("Backup downloaded.");
        },
      }),
      el("button.btn", {
        type: "button", text: "Copy JSON",
        onClick: async () => {
          const text = buildExport(getLibrary());
          try {
            await navigator.clipboard.writeText(text);
            toast("Backup copied to clipboard.");
          } catch {
            toast("Copy failed — use Download instead.");
          }
        },
      })
    )
  );
  wrap.appendChild(exportSection);

  const importSection = el("div.panel-section");
  importSection.appendChild(el("h2", { text: "Import" }));
  importSection.appendChild(el("p.section-sub", { text: "Restores a backup file. You can replace the current library or merge into it." }));

  const fileInput = el("input", { type: "file", accept: "application/json,.json", style: { display: "none" } });
  const textarea = el("textarea.textarea", { placeholder: "…or paste backup JSON here", spellcheck: "false" });
  const error = el("div.field-error");

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    textarea.value = await file.text();
    error.textContent = "";
  });

  importSection.appendChild(fileInput);
  importSection.appendChild(
    el("div.row-inline", { style: { marginBottom: "14px" } },
      el("button.btn", { type: "button", text: "Choose file…", onClick: () => fileInput.click() }),
      el("span.field-hint", { text: "A .json file from this app" })
    )
  );
  importSection.appendChild(el("div.field", el("label", { text: "Or paste JSON" }), textarea));
  importSection.appendChild(error);
  importSection.appendChild(
    el("div.row-inline",
      el("button.btn.btn-primary", {
        type: "button", text: "Check and import",
        onClick: async () => {
          error.textContent = "";
          const result = validateImport(textarea.value);
          if (!result.ok) {
            error.textContent = result.errors.join(" ");
            return;
          }
          await confirmImport(result, rerender);
        },
      })
    )
  );
  wrap.appendChild(importSection);

  return wrap;
}

function confirmImport(result, rerender) {
  return new Promise((resolve) => {
    const restorePassword = el("input", { type: "checkbox" });
    const content = el("div",
      el("div.notice", {
        text: `Found ${result.counts.shelves} shelf${result.counts.shelves === 1 ? "" : "s"} and ${result.counts.videos} video${result.counts.videos === 1 ? "" : "s"}.`,
      }),
      result.warnings.length
        ? el("div.notice.warn", { text: result.warnings.join(" ") })
        : null,
      el("label.checkbox-row",
        restorePassword,
        el("span", { text: "Also restore the parent password from this file" })
      ),
      el("p.field-hint", { text: "Merging keeps existing shelves and adds anything new by video id." })
    );

    const handle = openModal({
      title: "Import library",
      content,
      actions: [
        { label: "Cancel", onClick: (close) => { close(); resolve(); } },
        { label: "Merge", onClick: (close) => { applyImport("merge"); close(); resolve(); } },
        { label: "Replace", variant: "primary", onClick: (close) => { applyImport("replace"); close(); resolve(); } },
      ],
    });

    function applyImport(mode) {
      const lib = getLibrary();
      let next = result.data;
      if (mode === "merge") {
        const merged = mergeLibraries(lib, result.data);
        next = merged.library;
      }
      if (result.auth && restorePassword.checked) next.auth = result.auth;
      else next.auth = lib.auth;

      lib.shelves = next.shelves;
      lib.settings = next.settings;
      lib.auth = next.auth;
      save({ immediate: true });
      toast(mode === "merge" ? "Library merged." : "Library replaced.");
      rerender();
    }
  });
}
