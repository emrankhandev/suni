import { el, ICONS, svg } from "../dom.js";

/**
 * Overlay drawer listing every playlist.
 *
 * Hidden by default; the hamburger slides it over the content with a dim
 * backdrop. Esc, the backdrop or picking a playlist closes it. It is never
 * visible during playback.
 */
export function mountDrawer({ library, activeShelfId = null, onOpenShelf, onHome }) {
  const host = document.getElementById("app");
  if (!host) return { open() {}, close() {}, toggle() {}, destroy() {} };

  // Only playlists appear in the menu.
  const playlists = library.shelves.filter(
    (shelf) => shelf.kind === "playlist" && (Boolean(shelf.playlistId) || shelf.items.length > 0)
  );

  const nav = el("nav.drawer-nav", { "aria-label": "Shelves" });

  nav.appendChild(
    el("button.drawer-item", {
      type: "button",
      title: "Home",
      onClick: () => {
        close();
        if (onHome) onHome();
        else history.back();
      },
    },
      el("span.drawer-icon", svg(ICONS.home)),
      el("span.drawer-label", { text: "Home" })
    )
  );
  nav.appendChild(el("div.drawer-divider", { role: "separator" }));

  if (!playlists.length) {
    nav.appendChild(el("p.drawer-empty", { text: "No playlists yet" }));
  }

  for (const [index, shelf] of playlists.entries()) {
    if (index > 0) nav.appendChild(el("div.drawer-divider", { role: "separator" }));
    nav.appendChild(
      el("button.drawer-item", {
        type: "button",
        title: shelf.title,
        class: shelf.id === activeShelfId ? "active" : null,
        "aria-current": shelf.id === activeShelfId ? "page" : null,
        onClick: () => {
          close();
          onOpenShelf?.(shelf.id);
        },
      },
        el("span.drawer-icon", svg(ICONS.playlist)),
        el("span.drawer-label", { text: shelf.title })
      )
    );
  }

  const trigger = el("button.menu-btn", {
    type: "button",
    "aria-label": "Open menu",
    "aria-controls": "app-drawer",
    "aria-expanded": "false",
    onClick: () => (open ? close() : show()),
  }, svg(ICONS.menu));

  const panel = el("aside.drawer", {
    id: "app-drawer",
    role: "dialog",
    "aria-modal": "true",
    "aria-label": "Playlists",
    "aria-hidden": "true",
  },
    el("div.drawer-head",
      el("div.brand-mark", svg(ICONS.play)),
      el("span.drawer-title", { text: library.settings.appName || "Suni" })
    ),
    nav
  );

  const backdrop = el("div.drawer-backdrop", { onClick: () => close() });
  host.appendChild(backdrop);
  host.appendChild(panel);

  let open = false;
  let restoreFocus = null;

  function onKey(event) {
    if (!open) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key !== "Tab") return;
    const focusables = panel.querySelectorAll('button, [href], [tabindex]:not([tabindex="-1"])');
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function show() {
    if (open) return;
    open = true;
    restoreFocus = document.activeElement;
    panel.classList.add("open");
    backdrop.classList.add("open");
    panel.setAttribute("aria-hidden", "false");
    document.addEventListener("keydown", onKey, true);
    trigger.setAttribute("aria-expanded", "true");
    panel.querySelector(".drawer-item")?.focus({ preventScroll: true });
  }

  function close() {
    if (!open) return;
    open = false;
    panel.classList.remove("open");
    backdrop.classList.remove("open");
    panel.setAttribute("aria-hidden", "true");
    document.removeEventListener("keydown", onKey, true);
    trigger.setAttribute("aria-expanded", "false");
    if (restoreFocus instanceof HTMLElement) restoreFocus.focus({ preventScroll: true });
    restoreFocus = null;
  }

  return {
    open: show,
    close,
    toggle: () => (open ? close() : show()),
    isOpen: () => open,
    trigger,
    destroy: () => {
      document.removeEventListener("keydown", onKey, true);
      backdrop.remove();
      panel.remove();
    },
  };
}