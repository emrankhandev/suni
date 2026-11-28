---
title: "Why I built a video app for my kid, and how you can use it"
description: "A parent-curated video player with a daily time limit. No login, no tracking, no server — just static files in your browser."
tags: [side-project, parenting, javascript, pwa]
cover: ../assets/app-home-dark.jpg
---

# Why I built a video app for my kid

My kid doesn't want to watch a video. She wants to watch *the next* video. Then the one after that.

That's not her fault. YouTube is engineered that way. Autoplay, the suggested-video wall, the comments, the shorts — every one of those is a designed path from "one video" to "ninety minutes later." I'd hand over a tablet for a single episode of something and get it back forty minutes past bedtime.

I tried the usual answers. YouTube Kids still has an endless feed, just with a different ranking. Screen-time limits on the device work at the OS level, which means they nag rather than guide — the kid doesn't learn what a good stopping point looks like, she just learns the tablet has a timer.

What I actually wanted was simpler than any of those products:

> Give a child a small, closed set of videos a grown-up chose — a TV channel, not a feed — with a daily budget enforced by the app itself.

So I built it. It's called Pebble. Everything below is what I learned, and how you can use it.

---

## The problem, stated properly

The real issue isn't "too much screen time." It's **an interface that's bigger than the child**.

A five-year-old can't yet judge that a thumbnail looks exciting but the video is junk. She can't decide when to stop, because there's no natural stopping point — every ending is followed by another beginning. So she keeps going, and the interface keeps offering.

The fix isn't a better suggestion algorithm. It's removing the suggestions.

There were three things I refused to compromise on:

1. **The library is closed.** Search must only match what I added. If I didn't approve it, it doesn't exist.
2. **The clock counts watching, not time.** If she pauses to eat lunch, that's not watching. Opening the app to browse isn't watching either.
3. **Nothing leaves the device.** No login, no email, no analytics, no server to go down or get acquired or leak.

That third one turned out to be the most important design constraint — and it's the reason the whole thing fits in a handful of files.

---

## How I built it

No framework. No build step. No dependencies at all. It's static files, a stylesheet, and ES modules you can open in a text editor.

That's not minimalism for its own sake. Every dependency is something that can break, need updating, or collect data. A thing that ships as `index.html` plus `js/` can't do any of that.

### The one hard problem: YouTube's end screen

YouTube's "more videos" wall is painted inside a **cross-origin iframe**. You cannot style it, you cannot delete its buttons, and no embed parameter removes it — `rel=0` only limits it to the same channel.

I tried the obvious things and they all failed, because the wall lives in a document my CSS can never reach.

What works:

- A **transparent shield** over the iframe swallows every click, so nothing inside YouTube's frame is tappable.
- An **opaque curtain** covers the frame entirely, so the wall is never seen.
- For a single video, playback **stops about two seconds before the end** — before the end screen can render.
- On top of that, an **end panel of my own** offers "watch again" or "choose something else."

The consequence is that the app has to supply its own controls: a progress bar, play/pause, skip. YouTube's own player is visible behind the shield but completely inert. That was the price of admission, and it's worth it — the alternative is handing my kid a scrolling wall of thumbnails.

### Time is credited by the player, not the clock

If you count wall-clock time, you get gamed by every pause and every buffer. Instead, the app talks to the YouTube iframe over `postMessage` and reads the player's own `currentTime`, crediting only the seconds that actually advanced.

That means: pausing costs nothing. Buffering costs nothing. Leaving the tab costs nothing. Seeking backwards **resets the credit baseline**, so scrubbing back and forth can't inflate your allowance.

If the app can't reach the player — plain HTTP on a LAN, where the API is restricted — it falls back to wall-clock timing and says so, honestly, in the player.

### One tab at a time

A clever loophole: open two tabs, and each one runs its own timer against the same budget, so you get double the time.

A `BroadcastChannel` ping/pong means the second tab shows "already open in another tab" instead of silently running. Annoying once, correct forever after.

### Passwords that are only useful to a child

The parent area is behind a password, hashed locally with PBKDF2-SHA256 (210k iterations) and a random salt. Five wrong attempts trigger an exponential cooldown.

I want to be honest about what this is: **a child lock, not a vault.** It keeps my kid out. It won't stop an adult with devtools. Pretending otherwise would be a lie in the docs, so the docs say it plainly.

### Making it feel like a real app

Parents need it on a tablet, on a home screen, without a browser bar. That's a web manifest, maskable icons, and a service worker that caches the app shell so it opens instantly — and still opens on a plane, even though the videos themselves need the network.

One gotcha worth writing down, because I hit it: **`background-clip: text` does not survive PDF export.** The gradient on the handbook's cover printed as a solid purple bar until I overrode it to a flat color in the print stylesheet.

### Things I'd do differently

Two, honestly:

- **The setup wizard used to create a shelf.** That turned out to be wrong — a parent hitting setup before knowing what a shelf is has no way to name it well. Now the app starts empty and *teaches* on the empty screen instead.
- **I under-estimated accessibility.** My first version required pressing and *holding* a circle to dismiss the idle lock. Fine with a finger, miserable with a keyboard or a screen reader. Now a single Enter press does it, the tabs respond to arrow keys, and the parent panel traps focus properly.

---

## How to use it

### Install it

It's a web app, so there's nothing to install from a store.

1. Open the app in your browser.
2. Use your browser's **Share → Add to Home Screen** (Safari) or **Install** (Chrome).
3. It opens like an app from then on.

### First run

Three steps, about a minute:

1. **Name the app.** Whatever your child already recognises — her own name works well.
2. **Choose a parent password.** This opens the Parent area and unlocks the app when time runs out.
3. **Pick a daily limit.** Thirty minutes is a sensible start.

> **Write the password down.** There's no "forgot password" link, because there's no account behind it. It exists only on that device.

### Add videos

1. On YouTube, tap **Share → Copy link**.
2. In the app: **Parent → Add content**.
3. Pick the shelf, paste the link, check the preview, press **Add**.

You can paste a whole list at once — one link per line — and the preview tells you what each one will do before anything is saved.

A **video** link joins a shelf you choose. A **playlist** link becomes a shelf of its own. A **channel** link makes an empty shelf you fill yourself.

### Living with it

- Search only ever finds what you added. That's the point.
- Five minutes before time runs out, then one minute, a small reminder appears. Then the screen changes to a calm **"Time's up for today."**
- If the app sits untouched, it asks **"Still there?"** — a hold-to-continue, so a forgotten tablet doesn't keep watching alone.
- Everything resets each morning, by itself.

### Please back it up

This is the only part where a mistake can't be undone. Your library lives in **one browser, on one device**. Clearing site data erases it.

**Parent → Backup → Download backup** gives you a JSON file. Keep it somewhere safe. Restoring on a new device takes ten seconds and carries your shelves across — the password isn't included, on purpose.

---

## What it costs, and what it collects

Nothing on both counts, and that's structural rather than a policy promise:

- **No login, no email, no account.**
- **No server** — so there's nowhere for data to go, and nothing to get acquired.
- **No analytics.** I genuinely cannot tell you how many people use this.
- **No dependencies** that could phone home.

The only network calls are the ones you'd expect: YouTube for the videos, and a public Invidious-style service when you ask it to look inside a playlist.

---

## Try it

The source is on GitHub: **[emrankhandev/suni](https://github.com/emrankhandev/suni)**

Serve the folder and open it:

```bash
python3 -m http.server 8000
```

Then read the parent handbook — written for a non-technical reader, in English and Bangla:

- [English handbook](../book/index.html)
- [বাংলা নির্দেশিকা](../book/index.bn.html)

If you use it, I'd like to hear what breaks. That's the part I can't test myself: every child finds a different hole.

---

*Built with ♥ by [Emran Khan](https://emrankhan.dev/).*
