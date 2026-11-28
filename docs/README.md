# Kid Video App

A small, self-contained web app that gives a child a curated set of YouTube videos
with a daily watching-time limit. There is no backend, no build step, and no account:
it runs as static files straight from `index.html` and keeps everything in the
browser's `localStorage`.

The idea is simple. A grown-up decides **which** videos exist and **how long** they
can be watched. The child sees only those videos, in a clean, distraction-free grid,
and the app enforces the time budget on its own.

---

## At a glance

| | |
| --- | --- |
| **What it is** | Static, offline-first web app (HTML + CSS + ES modules) |
| **Who it's for** | Children watching, parents curating and configuring |
| **Data storage** | Browser `localStorage` on one device |
| **Dependencies** | None — no npm packages, no bundler |
| **Backend** | None |
| **Theming** | Follows the OS light/dark preference |
| **Setup** | First-run wizard on first launch |

---

## Why it exists

YouTube's own interface is built for endless browsing: recommendations, comments,
autoplay-next, and a suggested-video wall. For a young child that surface is far too
big and far too sticky.

This app inverts that. The library is *closed* — search only ever matches videos a
parent already added — and every timer decision is made locally. The result is a
"TV channel" feel: a fixed set of approved shows, a time budget, and a friendly
screen when the budget is spent.

---

## How it works

```
index.html
  └── js/app.js                 boot, routing, time enforcement, tab guard
        ├── js/state.js         the library: load/normalize/save (localStorage)
        ├── js/auth.js          parent password (PBKDF2 + salt), lockout
        ├── js/timer.js         daily budget, warnings, limit events
        ├── js/idle.js          idle lock + press-and-hold control
        ├── js/player.js        YouTube iframe bridge, real playback timing
        ├── js/views/home.js    kid home: shelves, search, drawer
        ├── js/views/player.js  full-screen player overlay
        ├── js/views/parent.js  parent area (5 tabs)
        ├── js/views/locks.js   setup wizard, idle lock, time-up lock
        └── js/backup.js        export / import / merge
```

The app boots by loading the library, building the timer and idle watcher, then
checking `hasPassword()`. If no password is set it shows the **setup wizard**;
otherwise it renders the **kid home screen** and re-renders it whenever the day
rolls over.

### The data model

Everything lives under one `localStorage` key, `kva.library.v1`, and is normalized
on every load so older or hand-edited data can't break the app.

```js
{
  version: 1,
  auth: { algo, iterations, salt, hash, failed, lockedUntil } | null,
  settings: {
    appName: "Pebble",              // shown in the header, drawer, tab title
    dailyLimitMinutes: 30,        // 5–180
    idleLockMinutes: 10,          // 0 = off
    warnAtMinutes: [5, 1],        // toast thresholds
    holdToResumeMs: 1500,         // idle-lock hold duration
  },
  shelves: [                      // ordered; this is the home-screen order
    {
      id, kind: "videos" | "playlist" | "channel",
      title,
      sourceUrl, playlistId, expanded,
      items: [{ id, title, addedAt }],
    },
  ],
  watch: { day, usedMs, bonusMs, warned: [] },  // today's usage
  ui: { lastShelfId },
}
```

---

## Design decisions worth knowing

**Time is credited from the player, not the clock.** The `PlayerBridge` listens to
YouTube's `postMessage` API and accrues time from the player's own `currentTime`
values. Pausing, buffering, seeking backwards, or leaving the tab cannot inflate the
budget. If the player never reports state (non-secure context), it falls back to
wall-clock timing and tells the user the timing is approximate.

**Search is library-only.** `searchLibrary()` normalizes text and matches against
shelf titles and item titles. It never queries YouTube, so it can't surface anything
a parent didn't add.

**The player's end screen is hidden, not styled.** YouTube's "more videos" wall is
painted inside a cross-origin iframe, so it cannot be removed with CSS or an embed
parameter. The player stops a single video ~2 seconds before the end, hides the
iframe behind an opaque curtain, and covers it with an in-app end panel. A
transparent shield also swallows clicks so nothing inside the frame is tappable.

**Passwords are hashed locally.** `auth.js` derives a key with PBKDF2-SHA256 (210k
iterations) and a random salt, stored as base64. It has a `djb2` fallback for
non-secure contexts. Five wrong tries trigger an exponential cooldown.

**One tab at a time.** A `BroadcastChannel` ping/pong means a second tab shows an
"Already open" screen, so two players can't each spend the same budget.

---

## Running it

No install or build step is required.

```bash
# from the project root
python3 -m http.server 8000
# then open http://localhost:8000
```

Opening `index.html` directly also works, but serving over `http://localhost` is
recommended: `crypto.subtle` (used for the password hash) is only available in a
secure context.

### Debug mode

Add `?debug` to the URL to mount a HUD and a `window.__kva` helper:

```js
__kva.setDay("2026-01-01")  // pretend it's another day
__kva.addUsed(60000)        // consume a minute
__kva.library()             // inspect the live library object
__kva.resetAll()            // wipe and reload
```

---

## Documentation

| Document | What's inside |
| --- | --- |
| [FEATURES.md](./FEATURES.md) | Every feature, how it behaves, and the file that implements it |
| [USER-MANUAL.md](./USER-MANUAL.md) | Step-by-step guide for parents, written in plain language |

---

## Limitations

- Data is per-browser and per-device; clearing site data erases the library
  (export a backup first).
- Playlist/channel lookups use public third-party Invidious-style APIs that
  can be slow or unavailable; the app degrades to the shelf as-is.
- The password is a deterrent for a child, not real security against someone
  with devtools access.
