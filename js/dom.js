const SVG_NS = "http://www.w3.org/2000/svg";

export function el(tag, props = null, ...children) {
  const [name, ...classes] = String(tag).split(".");
  const node = document.createElement(name || "div");
  if (classes.length) node.className = classes.join(" ");

  // Allow el(tag, child) / el(tag, [children]) without an explicit props object.
  const isProps = props !== null
    && typeof props === "object"
    && !Array.isArray(props)
    && !(props instanceof Node);
  if (props !== null && props !== undefined && !isProps) children.unshift(props);

  if (isProps) {
    for (const [key, value] of Object.entries(props)) {
      if (value === null || value === undefined || value === false) continue;
      if (key === "class") node.className += (node.className ? " " : "") + value;
      else if (key === "text") {
        // Passing a node here would stringify to "[object HTMLSpanElement]".
        if (value instanceof Node) node.appendChild(value);
        else node.textContent = String(value);
      }
      else if (key === "html") node.innerHTML = value;
      else if (key === "dataset") Object.assign(node.dataset, value);
      else if (key === "style") Object.assign(node.style, value);
      else if (key.startsWith("on") && typeof value === "function") {
        node.addEventListener(key.slice(2).toLowerCase(), value);
      } else if (key === "value" || key === "checked" || key === "disabled" || key === "selected" || key === "hidden") {
        node[key] = value;
      } else node.setAttribute(key, value === true ? "" : String(value));
    }
  }
  appendAll(node, children);
  return node;
}

function appendAll(node, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) appendAll(node, child);
    else if (child instanceof Node) node.appendChild(child);
    else node.appendChild(document.createTextNode(String(child)));
  }
}

export function svg(paths, viewBox = "0 0 24 24") {
  const root = document.createElementNS(SVG_NS, "svg");
  root.setAttribute("viewBox", viewBox);
  root.setAttribute("aria-hidden", "true");
  for (const d of paths) {
    const p = document.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    root.appendChild(p);
  }
  return root;
}

export const ICONS = {
  play: ["M8 5v14l11-7z"],
  pause: ["M6 5h4v14H6zM14 5h4v14h-4z"],
  back10: ["M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"],
  forward10: ["M12 5V1l5 5-5 5V7c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6h2c0 4.42-3.58 8-8 8s-8-3.58-8-8 3.58-8 8-8z"],
  back: ["M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"],
  next: ["M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z"],
  close: ["M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"],
  plus: ["M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"],
  trash: ["M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"],
  up: ["M12 8l-6 6 1.41 1.41L12 10.83l4.59 4.58L18 14z"],
  down: ["M12 16l6-6-1.41-1.41L12 13.17 7.41 8.59 6 10z"],
  lock: ["M18 8h-1V6c0-2.76-2.24-5-5-5S7 3.24 7 6v2H6c-1.1 0-2 .9-2 2v10c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V10c0-1.1-.9-2-2-2zm-6 9c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm3.1-9H8.9V6c0-1.71 1.39-3.1 3.1-3.1 1.71 0 3.1 1.39 3.1 3.1v2z"],
  search: ["M15.5 14h-.79l-.28-.27A6.47 6.47 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"],
  menu: ["M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z"],
  home: ["M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z"],
  playlist: ["M4 6h11v2H4zM4 11h11v2H4zM4 16h7v2H4zM17 9v8l6-4z"],
  heart: ["M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"],
  upload: ["M9 16h6v-6h4l-7-7-7 7h4v6zm-4 2h14v2H5v-2z"],
  info: ["M11 7h2v2h-2zm0 4h2v6h-2zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z"],
};

export function formatDuration(ms) {
  const totalMinutes = Math.max(0, Math.round(ms / 60000));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

let toastTimer = null;
let modalCounter = 0;

export function toast(message, { duration = 3200 } = {}) {
  const root = document.getElementById("toast-root");
  if (!root) return;
  const node = el("div.toast", { role: "status", text: message });
  root.appendChild(node);
  window.setTimeout(() => {
    node.classList.add("leaving");
    window.setTimeout(() => node.remove(), 260);
  }, duration);
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toastTimer = null; }, duration);
}

export function openModal({ title, subtitle, content, actions = [], wide = false, onClose = null }) {
  const root = document.getElementById("modal-root");
  const previousFocus = document.activeElement;
  const titleId = `modal-title-${++modalCounter}`;

  const body = el("div.modal", {
    class: wide ? "wide" : null,
    role: "dialog",
    "aria-modal": "true",
    "aria-labelledby": title ? titleId : null,
    "aria-label": title ? null : "Dialog",
    tabindex: "-1",
  });
  if (title) body.appendChild(el("h2", { id: titleId, text: title }));
  if (subtitle) body.appendChild(el("p.modal-sub", { text: subtitle }));
  if (content) body.appendChild(content);

  const footer = el("div.modal-actions");
  for (const action of actions) {
    footer.appendChild(
      el(`button.btn${action.variant ? "." + action.variant : ""}`, {
        type: "button",
        text: action.label,
        disabled: action.disabled,
        onClick: () => action.onClick?.(close, body),
      })
    );
  }
  if (actions.length) body.appendChild(footer);

  const backdrop = el("div.modal-backdrop", {
    onClick: (event) => { if (event.target === backdrop) close(); },
  }, body);

  function onKey(event) {
    if (event.key === "Escape") { event.preventDefault(); close(); return; }
    if (event.key !== "Tab") return;
    const focusables = [...body.querySelectorAll(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )].filter((node) => node.offsetParent !== null || node === document.activeElement);
    if (!focusables.length) { event.preventDefault(); body.focus(); return; }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    // Focus can sit on the dialog container itself, so treat that as "outside".
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === body)) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && (active === last || active === body)) { event.preventDefault(); first.focus(); }
  }

  let closed = false;

  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener("keydown", onKey, true);
    backdrop.remove();
    if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true });
    onClose?.();
  }

  document.addEventListener("keydown", onKey, true);
  root.appendChild(backdrop);
  const autofocus = body.querySelector("input, textarea, select, button.btn-primary");
  (autofocus || body).focus?.({ preventScroll: true });
  return { close, node: body };
}

export function confirmDialog({ title, message, confirmLabel = "Confirm", cancelLabel = "Cancel", danger = true }) {
  return new Promise((resolve) => {
    let settled = false;
    const handle = openModal({
      title,
      content: el("p", { text: message, style: { color: "var(--muted)", fontSize: "14px", margin: 0, lineHeight: "1.6" } }),
      actions: [
        { label: cancelLabel, onClick: (close) => { settled = true; close(); resolve(false); } },
        { label: confirmLabel, variant: danger ? "danger" : "primary", onClick: (close) => { settled = true; close(); resolve(true); } },
      ],
      onClose: () => { if (!settled) resolve(false); },
    });
    return handle;
  });
}

export function throttle(fn, wait = 300) {
  let last = 0;
  let timer = null;
  return (...args) => {
    const now = Date.now();
    const remaining = wait - (now - last);
    if (remaining <= 0) {
      last = now;
      fn(...args);
    } else {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { last = Date.now(); fn(...args); }, remaining);
    }
  };
}
