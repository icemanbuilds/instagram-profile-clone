# Clearday: see your grid before you post

Add your photos and they appear at once in a phone-shaped Instagram-style profile, three to a row. Drag to reorder (long press on touch), tap a photo to move, crop, replace or remove it, and tap the name, bio or numbers to change them. Undo covers every change. Everything stays in your browser.

Two secondary ways in: **paste a web page link** (a small server photographs the page and cuts it into posts) and **Import from Instagram** (screenshots, your Instagram download, or an experimental bookmark button; all read in the browser). The design reasoning behind this screen is in [docs/refine-2.md](docs/refine-2.md).

- **Live app (GitHub Pages):** https://icemanbuilds.github.io/instagram-profile-clone/
- **Capture service:** see [DEPLOY.md](DEPLOY.md) for the current address and how it is hosted.

**No LLM runs anywhere at runtime.** Neither the browser app nor the capture service calls any model API or model CLI. Everything is deterministic code: headless Chromium for rendering, DOM measurements for where to cut, canvas for cropping, HTML/CSS/JS for the app.

| Phone | Desktop |
| --- | --- |
| ![Photos added on a phone](docs/screens/refine-2/02-photos-added-390.jpg) | ![The grid on desktop](docs/screens/refine-2/08-grid-1440.jpg) |

More screenshots, from the end-to-end check against the public site, are in [docs/screens](docs/screens).

## How it works

```
browser (static app)                      capture service (one endpoint)
--------------------                      -------------------------------
one screen + settings + import            POST /api/capture {url, wide}
posts + photos in IndexedDB     ── url ─▶ headless Chromium renders the page at 390px
settings in localStorage                  measures every line of text, picks cuts in gaps
export / import a .json file   ◀─ jpg ──  returns header + posts as JPEG data URLs
works offline (service worker)            stores nothing (10 min memory cache only)
```

**Header.** The top of the page down to a gap between lines, about one phone screen tall. If a section heading starts inside that window, the header ends just above it. On desktop the app also asks for a wide header rendered at 1280px.

**Posts.** Two modes, chosen per page and shown under the grid:
- *Page images* (four or more large images): one post per image, with the card around the image (title, price, caption) as the second carousel slide.
- *Sections* (text-led pages): full-width slices about 3:4 tall. Every cut is placed in a gap between text lines, preferring wide gaps between paragraphs and cards, and a new heading starts a new post. Slices under the same heading become one carousel. Short slices are padded with the page background so tiles never crop text at the sides.

**Highlights** are the page's section headings, with the first slice of each section as the cover. **Avatar** is the site's touch icon or a 64px+ icon, then its share image, otherwise initials.

Cookie and consent banners, fixed chat bubbles and repeated sticky headers are removed before the screenshot.

## Instagram profiles

Instagram refuses captures from servers (login wall or HTTP 429), so pasting an instagram.com link skips the server and shows one line pointing to **Import from Instagram** (import.html), which offers three routes, screenshots first. All three run entirely in the browser and work with the capture service down.

1. **Screenshots.** Pick screenshots of a profile from the phone gallery. `public/js/gridcut.js` finds the grid with plain pixel analysis: the background colour, the band of picture rows, background-coloured gutter columns that split the width into three equal columns, then gutter rows; partial rows at the screen edge are dropped. The top of the first screenshot becomes the header and the largest disc-shaped blob in it becomes the profile photo. Every box can be dragged or nudged by hand. Tiles that appear in more than one screenshot (overlapping scroll positions) are imported once, matched by an 8x8 colour thumbnail. Tested on rendered screenshots of the sample profile (phone light and dark, desktop), not on real Instagram screenshots.
2. **Data export ZIP.** The "Download your information" ZIP (JSON or HTML) is opened in the browser by `public/js/zip.js` (a small ZIP reader written for this project, using the built-in `DecompressionStream`; handles ZIP64) and parsed by `public/js/igexport.js`: username, name, bio, website, profile photo, follower and following counts, posts newest first, carousels kept as carousels, reels and videos marked (videos get a still frame). Instagram's escaped UTF-8 text is repaired. **Tested on synthetic exports** built by `scripts/make-synthetic-export.js` to follow Instagram's documented folder layout (current and older), **not on a real export**.
3. **Bookmarklet (experimental).** Run on your own logged-in profile tab, it reads the grid pictures, types (from the post links and icon labels) and profile text already on the page, opens Clearday in a new tab and hands the data over with `postMessage` (the receiving page accepts messages only from instagram.com origins). Pictures are copied as data where Instagram's image server allows cross-origin reads; otherwise Clearday keeps the picture links, which Instagram expires after a few days. Tested against a synthetic stand-in page served at a real `https://www.instagram.com/...` origin in headless Chromium, not against the live site; Instagram may change its markup or block the handoff at any time.

No route asks for or touches Instagram passwords or cookies. No third-party scraper sites are used, and no bot check or captcha is bypassed.

## Privacy

Everything you import or upload stays in this browser (IndexedDB and localStorage). Screenshots and export ZIPs are read locally and never uploaded. The only network call the app makes is "paste a page address", which sends that address to the capture service. Pages that may show Instagram picture links send no referrer.

## Run locally

Needs Node 22+ and a Chromium or Chrome binary.

```bash
npm ci
CHROMIUM_PATH=/usr/bin/chromium npm start      # http://127.0.0.1:4173
```

The server serves the static app from `public/` and the capture API from the same origin. Without the server, `public/` works on its own as a static site (uploads and editing work; capture needs the API).

Environment variables (all optional): `PORT` (4173), `HOST` (127.0.0.1), `CHROMIUM_PATH`, `ALLOWED_ORIGINS` (comma-separated origins allowed to call the API cross-origin), `STATIC_DIR` (empty string disables static serving), `TRUST_PROXY=1` (take the client address from `CF-Connecting-IP`), `MAX_CONCURRENT` (1), `RATE_PER_MINUTE` (4), `RATE_PER_HOUR` (30), `RATE_GLOBAL_PER_HOUR` (240), `DENY_ADDRESSES` (extra IPv4 addresses to refuse, such as the host's own public IP).

## Tests

```bash
npm run check    # syntax check, no em dashes in the app, no links to the imitated platform
npm test         # SSRF guard, CORS, error codes, rate limits, static serving, a real capture of the fixture article,
                 # ZIP and export parsing, and all three import routes in headless Chromium
node scripts/verify.js <base-url> <out-dir> [urls...]   # end-to-end in headless Chromium at 390 and 1440
```

A CI workflow (`check`, `test`, server smoke test) is ready in `deploy/github-actions/ci.yml`; see DEPLOY.md for switching it on.

## Safety of the capture service

- Only `http`/`https` on ports 80/443; no credentials in URLs; no `localhost`, `.local`, `.internal` or single-label hosts.
- Every request Chromium makes is intercepted and fetched by Node: the hostname is resolved, every answer is checked against private, loopback, link-local, CGNAT, multicast and metadata ranges, and the connection is pinned to the checked address. Redirects are re-checked hop by hop. Chromium itself never resolves or connects.
- Limits: 8 MB per resource, 30 MB and 180 requests per capture, 9 s per request, 50 s per capture, one capture at a time with a short queue, 4 per minute and 30 per hour per client, 240 per hour overall.
- WebSockets, workers, frames, forms and non-GET requests are blocked. Cookies are never forwarded.
- CORS: only the GitHub Pages origin and the service's own origin.
- No database, accounts, sessions or logs of content. Results stay in memory for ten minutes so a repeated capture is fast.

## Project layout

```
public/            static app (GitHub Pages serves this folder)
  index.html       the app: start screen and the grid (js/app.js, css/app.css)
  profile.html     old address, forwards to index.html
  settings.html    all settings (captions, carousels, highlights, saved copies, server address)
  import.html      Instagram routes: screenshots, data export ZIP, bookmarklet
  js/ css/ img/    no build step
server/            capture service (server.js, capture.js, regions.js, network.js)
tests/             node:test suites and the fixture article
scripts/           check, end-to-end verify, sample images, landing demo images, synthetic export, test screenshots
deploy/            systemd units for the capture service and its HTTPS tunnel
docs/screens/      screenshots from the end-to-end check
```

## Limits

- Pages behind logins, paywalls or bot checks capture the wall, not the content.
- Content loaded by scripts after the page settles, infinite scroll and canvas-only pages may come out partly blank. The capture covers the first 6,500 CSS pixels.
- Single-page apps that need WebSockets or service workers will not fully render (both are blocked for safety).
- The capture service's public address is a Cloudflare quick tunnel and changes if that tunnel restarts. Settings has a field to point the app at another address.
- Edits live in one browser. Clearing site data deletes them; export a setup file to keep a copy.

An independent preview tool. Not affiliated with Instagram or Meta. The layout imitates the profile page for previewing purposes; no logos or icon files from that platform are included.
