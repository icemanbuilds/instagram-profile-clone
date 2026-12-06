# Report

Date: 2026-12-06. Built by Claude (taking over from Codex) on the Instabox VM; capture service on the Oracle VM.

## Links

- **Repository (public):** https://github.com/icemanbuilds/instagram-profile-clone
- **App (GitHub Pages):** https://icemanbuilds.github.io/instagram-profile-clone/
- **Capture endpoint (https):** https://pride-protest-waters-greeting.trycloudflare.com (`/api/health`, `POST /api/capture`). The same address also serves the app. This is a Cloudflare quick tunnel: **not stable across tunnel restarts** (see below).

## What was built

- **Browser-first app** (`public/`, no build step): landing page, profile preview, settings. Posts and photos in IndexedDB, settings in localStorage, export/import of the whole setup as one JSON file, offline shell via service worker, clear offline state when the capture service is unreachable. Uploads, editing and the sample profile work with no backend.
- **Profile preview:** mobile and desktop layouts of the web profile page (top bar and bottom nav on phones; icon rail at 768 to 1263px, full side rail above), header made from the top of the captured page, avatar, stats, bio, highlights, Posts / Reels / Saved / Tagged tabs, 3:4 grid, post viewer (full screen on phones, dialog on desktop) with carousel slides, swipe, keyboard arrows, prev/next post, like, save, tag, edit link. Highlights open as timed stories.
- **Settings ("nice day" theme):** replace / add / remove photos per post and per carousel slide, add photos as separate posts or as one carousel, mark each post carousel (default) / photo / video / reel, reorder posts and slides, captions, Saved/Tagged flags, profile fields and photos, header on/off, highlights, export/import, reset, capture service address with a connection test. Works by tap on phones and by mouse or keyboard on desktop.
- **Capture service** (`server/`): one stateless endpoint. Headless Chromium at 390px (2x), consent banners and fixed overlays removed, text line boxes measured so every cut falls in a gap between lines, a header ending above the first section heading, page slices padded to 3:4, sections grouped into carousels, image-led pages turned into one post per image with its card as slide two, highlights from section headings, avatar from the site's large icon or share image (else initials). No LLM or model API anywhere.
- **Fixes to the weak points in Codex's verification2:** sparse text tiles (now full-width 3:4 slices cut between lines, short ones padded instead of shrunk), header cropped mid-word (cut is placed in a measured line gap), empty space in the post view (media box sized to the image ratio), generic font (system stack plus Roboto on Linux/Android, Hedvig Letters for Clearday's own pages), uneven shadowed tiles (flat, uniform 3:4 tiles, no shadows).
- **Design:** DESIGN.md lists every reference drawn from the design-ideas repo, the dials, palette, type and the antislop gate summary. No image from that repo is in the product; sample images are drawn by `scripts/make-samples.js`. No logo or icon file from the imitated platform is included; icons are drawn for the project. SKILLS_USED.md lists the skills found and how each was used (EasyUI was read but not used: it needs React + Tailwind, and this app is a static no-build folder).

## Oracle deployment

- Own systemd unit `ig-profile.service` (replaces Codex's unit of the same name), loopback `127.0.0.1:8810`, user `ig-profile`, `Nice=19`, batch CPU scheduling, idle IO, `CPUQuota=120%`, `MemoryHigh=1100M`, `MemoryMax=1400M`, one capture at a time. Verified on the box: NI 19, class B, IO class idle.
- HTTPS through the existing `ig-profile-tunnel.service` (cloudflared quick tunnel, unit updated, not restarted, so the address stayed the same).
- No other Oracle service was stopped, restarted or reconfigured. No new machines. Nothing that costs money.
- Host-only setting in `/etc/default/ig-profile`: the server's own public IP is on the deny list. Not in the repo.

## Verified

- `npm run check`: syntax of all JS, no em dashes in the app, no links to the imitated platform.
- `npm test`: 11 tests pass (SSRF guard incl. DNS answers in private space and rebinding, CORS, preflight, input validation, 413/415, rate limit, static serving and path traversal, and a real Chromium capture of the bundled fixture article checking header height, section carousels, highlights, avatar and 3:4 slice size).
- From Instabox, against the public endpoint: health OK; capture of example.com OK (13 s); a foreign `Origin` gets 403; `http://169.254.169.254/` gets 400.
- **End to end from outside the server:** `scripts/verify.js` opened the public Pages URL in headless Chromium at 390 and 1440, typed each URL into the landing page, waited for the grid, opened a post, then opened settings and switched a post to Reel. 8 of 8 runs passed with no page errors and no horizontal overflow:
  quotes.toscrape.com (3 posts), en.wikipedia.org/wiki/Sunrise (3), commons.wikimedia.org main page (7), developer.mozilla.org HTML docs (7 phone / 5 desktop). One run hit the 4-per-minute rate limit and succeeded after waiting, as designed. Screenshots in `docs/screens/`.
- Also verified locally earlier on books.toscrape.com (image mode, 17 posts) and gov.uk (5 posts).

## Audit before going public

- Scanned the working tree and full history for tokens, keys, private keys, passwords, IP addresses, SSH commands, Oracle details, personal data and third-party assets. No secrets, IPs or SSH commands found.
- Found in Codex's existing commit: an Instagram wordmark SVG, nine stock landscape photos with no licence record, and the owner's personal email as commit author. Action: started a clean history (3 commits) without those files, replaced the photos with code-drawn images, and set the commit author to the GitHub no-reply address. Briefs, handoff notes and NEEDS_USER.md are git-ignored. Codex's commit is kept only as the local branch `codex-backup`.
- **Incident:** my first force-push was rejected (the token has no `workflow` scope) but the visibility change in the same step went through, so the repo was public for under a minute while `main` still pointed at Codex's old commit (wordmark, stock photos, personal email as author). I set it back to private right away, pushed the clean history, checked that both remote branches held only the new commits, and then made it public again. That old commit may stay reachable by its SHA (`ed38739`) on GitHub's side until GitHub garbage-collects it; GitHub Support can purge it if needed.

## Not done or not stable

- **Capture address is not stable.** The quick tunnel's hostname changes if the tunnel restarts (Oracle reboot, cloudflared crash). Then Pages cannot capture until `public/js/config.js` is updated and `gh-pages` republished (users can also paste a new address in Settings). Tailscale Funnel would give a fixed address but needs a one-time switch in the Tailscale admin console: see NEEDS_USER.md (free, no domain).
- **CI and the Pages workflow are not active.** The GitHub token on this machine lacks the `workflow` scope, so `ci.yml` and `pages.yml` are in `deploy/github-actions/` instead of `.github/workflows/`. Pages is served from the `gh-pages` branch, a copy of `public/`, which has to be refreshed by hand after app changes. To enable both: run `gh auth refresh -s workflow` once, then move the two files (DEPLOY.md has the steps).
- Pages that need logins, WebSockets or service workers, or that load content late, capture partly. Captures cover the first 6,500 CSS pixels.
- Pixel parity with the real profile page was checked by eye against the platform's published layout values, not measured against live screenshots of the real site (no logged-in access was used).
