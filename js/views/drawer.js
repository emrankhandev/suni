import { el, ICONS, svg } from "../dom.js";
import { APP_VERSION } from "../version.js";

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

  // About panel: what this app is, plus the same credit shown in the parent
  // area. The credit lives inside this panel, so it only appears when About is
  // open.
  const aboutBody = el("div.drawer-about", { id: "drawer-about-body", hidden: true },
    el("p", {
      text: "A small video player you fill yourself. You choose the videos and the daily time limit; your child sees only those, with no recommendations and no way out into YouTube.",
    }),
    el("ul.drawer-about-list",
      el("li", { text: "No login, no account" }),
      el("li", { text: "Nothing collected or sent anywhere" }),
      el("li", { text: "Everything stays in this browser" })
    ),
    el("div.drawer-about-note",
      el("p", { text: "Available as a PWA for now. A mobile app is coming soon." }),
      el("p.drawer-about-version", { text: `Version ${APP_VERSION}` })
    ),
    el("div.drawer-credit",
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
      )
    )
  );

  const aboutToggle = el("button.drawer-item", {
    type: "button",
    "aria-expanded": "false",
    "aria-controls": "drawer-about-body",
    onClick: (event) => {
      const next = aboutBody.hidden;
      aboutBody.hidden = !next;
      event.currentTarget.setAttribute("aria-expanded", next ? "true" : "false");
    },
  },
    el("span.drawer-icon", svg(ICONS.info)),
    el("span.drawer-label", { text: "About" })
  );

  const foot = el("div.drawer-foot", aboutToggle, aboutBody);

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
      el("span.drawer-title", { text: library.settings.appName || "Pebble" })
    ),
    nav,
    foot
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