# Suni

**A calm, parent-curated video player for kids.**

Suni gives a child a small, closed set of videos that a grown-up chose, inside a
daily time budget. No feed. No recommendations. No comments. No way out of the
video and into YouTube.

Zero dependencies, no build step, no backend — it is static files and a browser.

<p align="center">
  <img src="docs/assets/home.svg" alt="The kid home screen: shelves of video cards with a daily time budget" width="820">
</p>

---

## Why

YouTube's interface is built for endless browsing. For a young child that surface
is too big and far too sticky: autoplay-next, a suggested-video wall, comments,
and one tap away from everything else on the platform.

Suni inverts that. The library is *closed* — search only ever matches videos a
parent already added — and the time budget is enforced locally, counting only the
seconds a video is actually playing. The result feels like a TV channel: a fixed
set of approved shows, a time limit, and a friendly screen when the limit is spent.

---

## What it does

| | |
|---|---|
| **Installable** | Add to home screen as a PWA; works offline for the app shell |
| **Time limit** | Daily budget that only counts while a video is playing |
| **Idle lock** | "Still there?" after inactivity, with a hold-to-resume control |
| **Closed library** | Shelves and playlists you approve; search never leaves your library |
| **Parent area** | Password-protected: time, shelves, add content, security, backup |
| **Theming** | Follows the system light/dark preference |
| **Backup** | Export and import the whole library as JSON |
| **Storage** | Everything stays in this browser's `localStorage` |

Full feature reference: [`docs/FEATURES.md`](docs/FEATURES.md).
Plain-language guide for parents: [`docs/USER-MANUAL.md`](docs/USER-MANUAL.md).

---

## Quick start

No install, no build step.

```bash
# from the project root
python3 -m http.server 8000
# open http://localhost:8000
```

On first launch a three-step wizard runs: **app name → parent password → daily
limit**. Then open the **Parent area** (`Add content`) to add shelves and paste
YouTube links.

> Serve over `http://localhost` or HTTPS rather than opening the file directly —
> `crypto.subtle`, used to hash the parent password, needs a secure context.

### Join a library

`seed-playlists.json` is a sample export (Cartoons, Songs, Science, George
Episodes). In the Parent area go to **Backup → Import** and choose it to get a
working library immediately.

---

## Architecture

```
index.html
  └── js/app.js                 boot, routing, time enforcement, single-tab guard
        ├── js/state.js         the library: load / normalize / save (localStorage)
        ├── js/auth.js          parent password (PBKDF2 + salt), lockout
        ├── js/timer.js         daily budget, warnings, limit events
        ├── js/idle.js          idle detection + press-and-hold control
        ├── js/player.js        YouTube iframe bridge, real playback timing
        ├── js/youtube.js       link parsing, titles, thumbnails
        ├── js/playlist.js      playlist/channel listing
        ├── js/backup.js        export / import / merge
        ├── js/dom.js           element helper, icons, modal + focus trap, toasts
        └── js/views/
              ├── home.js       kid home: shelves, search, drawer
              ├── cards.js      video cards and empty states
              ├── player.js     full-screen player overlay
              ├── parent.js     parent area (5 tabs)
              ├── locks.js      setup wizard, idle lock, time-up lock
              └── drawer.js     playlist drawer
```

### Data model

One `localStorage` key, `kva.library.v1`, normalized on every load so older or
hand-edited data can't break the app.

```js
{
  version: 1,
  auth: { algo, iterations, salt, hash, failed, lockedUntil } | null,
  settings: {
    appName: "Suni",              // header, drawer, tab title
    dailyLimitMinutes: 30,        // 5–120
    idleLockMinutes: 10,          // 0 = off
    warnAtMinutes: [5, 1],        // toast thresholds
    holdToResumeMs: 1500,         // idle-lock hold duration
  },
  shelves: [                      // ordered = home-screen order
    {
      id, kind: "videos" | "playlist" | "channel",
      title, sourceUrl, playlistId, expanded,
      items: [{ id, title, addedAt }],
    },
  ],
  watch: { day, usedMs, bonusMs, warned: [] },   // today only
  ui: { lastShelfId },
}
```

---

## Design decisions

**Time is credited by the player, not the clock.** `PlayerBridge` listens to
YouTube's `postMessage` API and accrues time from the player's own `currentTime`
values, so pausing, buffering, seeking backwards, or leaving the tab cannot
inflate the budget. Without a secure context the player reports no state, so the
app falls back to wall-clock timing and says so in the Player area.

**Search never leaves the library.** `searchLibrary()` normalizes text and matches
shelf and item titles. It cannot surface anything a parent didn't add.

**The end screen is hidden, not styled.** YouTube's "more videos" wall is painted
inside a cross-origin iframe, so no CSS trick or embed parameter removes it
(`rel=0` only limits it to the same channel). Single videos stop ~2s before the
end; the iframe is covered by an opaque curtain and an in-app end panel. A
transparent shield also swallows clicks, so nothing inside the frame is tappable.

**Passwords are hashed locally.** PBKDF2-SHA256, 210k iterations, random salt,
stored base64 with a `djb2` fallback for non-secure contexts. Five wrong attempts
trigger an exponential cooldown.

**One tab at a time.** A `BroadcastChannel` ping/pong means a second tab shows
"Already open", so two players can't spend the same budget twice.

---

## Accessibility

- Every interactive element is a real button or link; cards are `<button>`s.
- The parent area is a dialog with focus trapping, `Esc` to close, and focus
  restored on exit.
- Tabs form a proper `tablist` with roving `tabindex` and arrow/Home/End keys.
- The hold-to-resume control accepts a single `Enter`/`Space` press — holding a
  key for a precise duration is not a reasonable demand for a screen-reader user.
- Focus rings are visible, with a real outline in forced-colors mode.
- Lock screens announce themselves via `role="dialog"` + labelled/described-by.

---

## Deploy

Static hosting only; no build command and no output transformation.

- **Vercel** — import the repo, framework preset **Other**, build command empty,
  output directory `.`. `vercel.json` sets the manifest MIME type, keeps `sw.js`
  uncached, and adds `nosniff` / referrer headers.
- **Netlify** — publish directory `.`, no build command.

When you ship a change to the app shell, bump `CACHE` in `sw.js`
(`suni-shell-v1` → `v2`) so installed clients pick it up.

---

## Development

### Debug mode

Append `?debug` to the URL for a HUD and a `window.__kva` helper:

```js
__kva.setDay("2026-01-01")  // pretend it's another day
__kva.addUsed(60000)        // consume a minute
__kva.library()             // inspect the live library object
__kva.resetAll()            // wipe and reload
```

### Icons

`favicon.svg` is the source artwork. The PNGs in `icons/` are generated from the
same geometry (gradient tile, white play mark):

| File | Use |
| --- | --- |
| `icons/icon-192.png` | Android / manifest |
| `icons/icon-512.png` | Splash, stores |
| `icons/icon-maskable-512.png` | Full-bleed, art inside the 80% safe zone |
| `icons/apple-touch-icon.png` | iOS home screen (180×180) |

---

## Limitations

- Data is per-browser and per-device. Clearing site data erases the library —
  export a backup first.
- Playlist and channel lookups use public third-party Invidious-style APIs. They
  can be slow, rate-limited, or unavailable; the app degrades to the shelf as-is.
- The parent password is a deterrent for a child, not real security against
  someone with devtools access.
- An installed PWA keeps the manifest name ("Suni") even if you rename the app
  inside it; reinstall to update the home-screen label.

---

## License

Not specified yet.

<p align="center"><sub>Built with ♥ by <a href="https://emrankhan.dev/">Emran Khan</a></sub></p>
