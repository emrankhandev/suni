# Pebble

**A calm, parent-curated video player for kids.**

Pebble gives a child a small, closed set of videos a grown-up chose, inside a daily
time budget. No feed, no recommendations, no comments, and no way out of the video
and into YouTube.

No dependencies, no build step, no backend, no account. It is static files and a
browser, and everything stays on your device.

<p align="center">
  <img src="docs/assets/app-home-dark.jpg" alt="Pebble home screen in dark mode: a shelf of Mars videos from SciShow Kids and a shelf of Feelings and Emotions videos from Khan Academy Kids" width="880">
</p>

---

## Why

YouTube's interface is built for endless browsing. For a young child that surface
is too big and too sticky: autoplay-next, a suggested-video wall, comments, and
one tap from everything else on the platform.

Pebble inverts that. The library is *closed* — search only ever matches videos you
already added — and the time budget is enforced on the device, counting only the
seconds a video is actually playing. It behaves like a TV channel: a fixed set of
approved shows, a time limit, and a friendly screen when the limit is spent.

---

## What you get

- **A closed library.** Shelves and playlists you approve. Nothing else exists.
- **A daily time limit.** Counts only while a video plays, so pausing costs nothing.
- **An idle lock.** "Still there?" after inactivity, so a forgotten tablet doesn't
  keep watching alone.
- **A password-protected parent area.** Time, shelves, adding content, security and
  backup, all behind one password.
- **Installable.** Add it to a home screen as an app; the interface works offline.
- **Light and dark.** Follows your device setting.

<p align="center">
  <img src="docs/assets/app-parent-dark.jpg" alt="The parent area, showing today's time budget, the daily limit slider and extra-time controls" width="880">
</p>

---

## Try it

You need one thing: something to serve static files. Python is already on macOS
and most Linux systems.

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

On first launch a three-step wizard runs: **name the app → choose a parent
password → pick a daily limit**. Then open **Parent → Add content** to add videos.

> Use `http://localhost` or HTTPS rather than opening `index.html` directly. The
> password hashing needs a secure context, which `file://` does not provide.

### Adding videos

1. **Parent → Shelves → Add a shelf**, and name it after a subject or a channel.
2. **Parent → Add content**, paste one or more YouTube links, pick the shelf.
3. A playlist or channel link becomes a shelf of its own instead.

A shelf shows up on the home screen as soon as it has videos in it.

---

## For developers

The rest of this section is about the code. If you only want to use the app, stop
here.

### Shape of the code

```
index.html
  └── js/app.js            boot, routing, time enforcement, single-tab guard
        ├── js/state.js    the library: load / normalize / save
        ├── js/auth.js     parent password, lockout
        ├── js/timer.js    daily budget and warnings
        ├── js/idle.js     idle detection, hold-to-resume control
        ├── js/player.js   YouTube iframe bridge and playback timing
        ├── js/views/      home, cards, player overlay, parent area, locks, drawer
        └── js/backup.js   export / import / merge
```

Everything lives in `localStorage` under one key, normalized on every load so older
data can't break the app. There is no server to corrupt and nothing to migrate.

### Two decisions worth knowing

**Time is credited by the player, not the clock.** `PlayerBridge` reads YouTube's
own `currentTime` over `postMessage`, so pausing, buffering, seeking backwards or
leaving the tab cannot inflate the budget.

**The end screen is hidden, not styled.** YouTube's "more videos" wall is painted
inside a cross-origin iframe, so no CSS or embed parameter removes it. Single
videos stop about two seconds before the end and an opaque layer covers the frame.
A transparent shield also swallows clicks, so nothing inside YouTube's player is
tappable — Pebble provides its own progress bar and transport instead.

### Accessibility

Every control is a real button or link. The parent area is a dialog with focus
trapping, `Esc` to close, and focus restored on exit. Tabs respond to arrow keys,
Home and End. The hold-to-resume control accepts a single keypress, since holding a
key for a precise duration is not a reasonable ask of a screen-reader user.

### Deploy

Static hosting only — no build command and no output transformation.

- **Vercel** — import the repo, preset **Other**, build command empty, output `.`.
  `vercel.json` sets the manifest MIME type, keeps `sw.js` uncached, and adds
  `nosniff` and referrer headers.
- **Netlify** — publish directory `.`, no build command.

When the app shell changes, bump `CACHE` in `sw.js` (`pebble-shell-v1` → `v2`) so
installed copies update.

### Debug mode

Add `?debug` to the URL for a HUD and a `window.__kva` helper:

```js
__kva.setDay("2026-01-01")  // pretend it's another day
__kva.addUsed(60000)        // consume a minute
__kva.resetAll()            // wipe and reload
```

---

## Good to know

- Data lives in this browser on this device. Clearing site data erases the library,
  so export a backup first (**Parent → Backup**).
- Playlist and channel imports rely on public Invidious-style APIs. They can be slow
  or unavailable; when that happens the app leaves the shelf as it is.
- The parent password deters a child. It is not protection against someone with
  developer tools.
- An installed copy keeps the manifest name ("Pebble") even if you rename the app
  inside it. Reinstall to change the home-screen label.

---

## Documentation

| Document | What's inside |
| --- | --- |
| [`docs/FEATURES.md`](docs/FEATURES.md) | Every feature, how it behaves, and the file behind it |
| [`docs/USER-MANUAL.md`](docs/USER-MANUAL.md) | Step-by-step guide for parents, in plain language |

---

## License

Not specified yet.

<p align="center"><sub>Built with ♥ by <a href="https://emrankhan.dev/">Emran Khan</a></sub></p>
