# Features

A complete reference of what the app does, grouped by area. Each section names the
file that implements it so the docs stay anchored to the code.

Contents

1. [First-run setup](#1-first-run-setup)
2. [Kid home screen](#2-kid-home-screen)
3. [Video playback](#3-video-playback)
4. [Daily time limit](#4-daily-time-limit)
5. [Idle lock](#5-idle-lock)
6. [Parent area](#6-parent-area)
7. [Content management](#7-content-management)
8. [Security](#8-security)
9. [Backup and restore](#9-backup-and-restore)
10. [Appearance and theming](#10-appearance-and-theming)
11. [Safety rails](#11-safety-rails)

---

## 1. First-run setup

Shown once, when no parent password exists yet. Implemented in
`js/views/locks.js` (`renderSetupWizard`), and gated by `requireSetup()`.

The wizard is three steps with a progress indicator:

| Step | What it asks | Notes |
| --- | --- | --- |
| 1 | **App name** | Defaults to "Pebble"; max 40 characters; can be changed later in the parent area |
| 2 | **Parent password** | Minimum 4 characters, entered twice |
| 3 | **Daily limit** | Slider, 5–120 minutes, default 30 |

![Setup wizard](assets/setup.svg)

Finishing the wizard writes the password, saves the app name and daily limit, and
drops the parent straight onto the kid home screen. No shelf is created — an empty
screen invites the grown-up to add one from the Parent area.

---

## 2. Kid home screen

`js/views/home.js` (`renderHome`). This is what the child sees.

![Home screen](assets/app-home-dark.jpg)

**Header.** A menu button, the app brand (name + play mark), a search field, and a
"Parent" button — all on one compact row. On phones the search field collapses to an
icon and expands into a full-width bar on tap.

**Shelves.** Each shelf is a horizontally scrolling row of video cards with a
thumbnail, a title, and (for playlists) a video count. Rows show a "See all" button
when there are more than three videos, which opens a full grid.

**Cards.** A thumbnail with a play badge on hover, the title clamped to two lines,
and for playlists a "Playlist" subtitle plus a "View full playlist" affordance.
Broken thumbnails are removed and replaced with a letter tile, so a missing image
never leaves a broken-image icon.

**Drawer.** A hamburger opens a slide-over menu listing Home and every playlist,
separated by thin dividers. Dismissed with Esc, a backdrop tap, or by picking an item.
Only playlists appear there.

**Search.** Live, debounced (150 ms), and restricted to the approved library. Matches
are forgiving of case, accents, and punctuation. Results open the same player.

**Empty state.** With no content yet, the child sees a friendly "ask a grown-up"
message rather than a blank page.

---

## 3. Video playback

`js/views/player.js` (the overlay) and `js/player.js` (the `PlayerBridge`).

- **Full-screen overlay** with a titled top bar, a back button, and a "Next" button
  when the shelf has a following video.
- **Real playback timing.** The bridge speaks YouTube's `postMessage` API
  (`listening`, `getCurrentTime`, `infoDelivery`) and credits time from the player's
  own `currentTime`, capped per tick so a seek can't fast-forward the budget.
- **Auto-hiding chrome.** The top bar fades after ~2.2 s and returns on movement.
- **Clean ending.** A single video stops ~2 s before its end; the iframe is removed
  and an in-app "That's the end" panel offers Next / Back. This avoids YouTube's
  suggested-video wall, which cannot be styled from outside its iframe.
- **Click shield.** A transparent layer over the frame means nothing inside YouTube
  (including the end-screen grid) can be tapped.
- **Unavailable videos.** A private, removed, or embed-disabled video is replaced by
  a clear "This video can't play here" panel.
- **Playlists.** A collapsed playlist plays through YouTube's own playlist player and
  is allowed to advance on its own; an expanded playlist plays item by item.

---

## 4. Daily time limit

`js/timer.js` (`Timer`) and `js/state.js` (`dailyBudgetMs`, `remainingMs`).

- The budget is `dailyLimitMinutes` plus any bonus minutes a parent granted today.
- Time is only added while a video is **genuinely playing** (`Timer.addUsed`).
- Warning toasts fire at the configured thresholds (default: 5 and 1 minutes left),
  each shown once per day.
- When the budget hits zero, a full-screen **Time's up** lock appears; the player is
  destroyed so it can't be resumed from the player's own controls.
- The budget resets automatically on a new calendar day (`resetDayIfNeeded`), checked
  on every tick and on a 30-second interval.

![Time's up](assets/time-limit.svg)

---

## 5. Idle lock

`js/idle.js` (`IdleLock`, `attachHold`).

- If the app sits unused for `idleLockMinutes`, a calm "Still there?" lock appears.
- The child clears it by **pressing and holding** a circle for `holdToResumeMs`
  (default 1.5 s) — a small motor check that a toddler can't accidentally clear.
- Never triggers while a video is playing or while the parent area is open.
- A parent can open the parent area from the lock.
- Setting the idle lock to 0 turns it off.

---

## 6. Parent area

`js/views/parent.js` (`openParentPanel`). Reached from the header "Parent" button or
the "Parent" button on a lock screen. Always asks for the parent password — the
area is never left unlocked between visits.

![Parent area](assets/parent-area.svg)

Five tabs:

| Tab | Purpose |
| --- | --- |
| **Time** | Today's stats, daily-limit slider, "+15 min today", reset today's usage |
| **Shelves** | Add, rename, reorder, delete shelves; manage each shelf's videos |
| **Add content** | Paste YouTube links; preview what each link will do; commit |
| **Security** | App name, idle lock, change password, erase everything |
| **Backup** | Export to JSON, import from file or pasted JSON, merge or replace |

---

## 7. Content management

Shelves come in three kinds, and the app decides which to create based on the link:

- **videos** — an ordinary row of individual videos. Paste video links to fill it.
- **playlist** — created automatically when a playlist link is pasted. It plays as a
  whole playlist, and can optionally be "expanded" into its individual videos.
- **channel** — created when a channel link is pasted. It's a placeholder shelf you
  then fill with individual video links.

**Adding links** (`renderAddPanel`) accepts videos, playlists, and channels in one
paste. A live preview table shows, per link: the thumbnail, the id, and exactly what
will happen — *add to "Cartoons"*, *create a playlist shelf*, *already on this shelf*,
*duplicate in this paste*, or *not a usable link*. Nothing is added until the button
is pressed. Shorts links are rejected on purpose.

After adding videos, the app best-effort fetches each real title via YouTube's oEmbed
endpoint; failures leave the video id as the label.

**Expanding a playlist** (`applyPlaylistVideos`) looks inside the playlist through
public Invidious-style APIs, then lets a parent choose **Replace** or **Merge**. An
expanded playlist shows real thumbnails and plays one video at a time, so it's fully
covered by the time limit.

---

## 8. Security

`js/auth.js`.

- The parent password is derived with **PBKDF2-SHA256, 210,000 iterations**, and a
  random 16-byte salt. Stored as base64 under `auth`, never in plain text.
- A `djb2` fallback path exists for non-secure contexts where `crypto.subtle` is absent.
- **Lockout:** after 5 wrong attempts the wait doubles (30 s, 60 s, … up to 5 min).
- Comparison is constant-time over the derived bytes.
- The password is required every time the parent area opens; nothing is left
  unlocked between visits.
- Password changes verify the current password first.

---

## 9. Backup and restore

`js/backup.js`.

- **Export** downloads a JSON file (`kid-video-library-YYYY-MM-DD.json`) containing
  version, settings, and shelves. The password and today's time are **not** included.
  "Copy JSON" puts the same payload on the clipboard.
- **Import** validates size (≤ 2 MB), shape (≤ 200 shelves, ≤ 500 items per shelf),
  then normalizes before use. It can **replace** the library or **merge** into it,
  merging by shelf id and video id.
- Optionally restores the parent password from the file if one is present.
- Every import is validated and normalized first, so a malformed file is rejected with
  a readable error rather than corrupting state.

---

## 10. Appearance and theming

`css/styles.css`.

- Semantic color tokens drive **both** light and dark themes; the app follows the OS
  preference via `prefers-color-scheme`, with `color-scheme: light dark` declared.
- Every surface is covered, including the full-screen player chrome, the end panel,
  locks, modals, and the setup wizard — not just the main page.
- Layout is a centered column capped at **1024 px** (iPad landscape), with a
  dedicated phone breakpoint that keeps the header on one row and collapses search to
  an icon.
- Respects `prefers-reduced-motion`.

---

## 11. Safety rails

- **Library-only search** — cannot surface anything a parent didn't add.
- **No recommendations** in the app; YouTube's are hidden behind the curtain/shield.
- **One tab at a time** — a second tab shows "Already open" (`BroadcastChannel`).
- **Shorts blocked** at the link-parsing stage.
- **Destroyed player at the limit** — a spent budget cannot be resumed in place.
- **No accounts, no network identity, no analytics.**
