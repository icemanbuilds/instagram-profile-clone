# PROGRESS (Claude, taking over from Codex)

Updated: 2026-12-06 (UTC)

## Status
- [x] Read HANDOFF_CLAUDE.md, BRIEF.md, BRIEF2.md, BRIEF3.md, Codex commit + uncommitted work, verification2 screenshots
- [x] Read skills: easyui, frontend-design, antislop (+ui, copywriting, human, layoutmobile); design-ideas repo
- [x] Rewrite capture engine (line-safe cuts, carousels from page bands, hidden overlays)
- [x] Rewrite browser app: landing, profile, settings (IndexedDB, export/import, offline)
- [x] Tests + CI (11 tests pass locally)
- [x] Local verification at 390 / 1440 on 4 URLs (books, quotes, wikipedia, gov.uk): all pass
- [x] Secret/history audit (clean history, no-reply author), repo public, Pages live from gh-pages
- [x] Oracle: capture endpoint deployed (nice 19, batch, idle IO, MemoryMax 1400M), https via quick tunnel; Funnel needs admin consent (NEEDS_USER.md)
- [x] External end-to-end verification 8/8 (4 URLs x 390/1440), docs/screens, REPORT.md

## Notes
- Oracle `ig-profile` unit replaced with the new build; tunnel kept running so the URL did not change.
- Open items: stable URL (Funnel consent), workflow-scope token for CI/Pages workflow. See REPORT.md.

## BUGFIX_1 (2026-12-06, done and verified)
Cause: a site refusing the capture (Instagram answered Oracle with HTTP 429) was returned as HTTP 502; the Cloudflare tunnel replaces 502 bodies with its own page without CORS, so the browser showed "capture service could not be reached".
Fix:
- No gateway codes from the API any more. Target-site problems: 422 `blocked` (site status 401/403/429/999 or a login wall), 422 `site-error` (other 4xx/5xx), 424 `unreachable` (DNS, connection, TLS, private address), 408 `timeout`. Our own limits: 429 `rate-limit` / `busy` (queue full used to be 503). Internal failures: 500. All JSON with CORS.
- Login walls on Instagram, Facebook, Threads, X, LinkedIn and TikTok are detected after the page settles (title, login URL, password box), so a "Page not found / Log in" wall is not captured as a profile.
- The real reason for a failed page load is kept (Chromium only reports net::ERR_FAILED), and the status of an empty-body 403/429 is recovered.
- App: a title and message for each case. For Instagram and other login-walled sites: "Instagram blocks automated capture ..." with "Add photos instead" and "Open settings"; no retry button for blocked sites.
- Tests: tests/errors.test.js (7 tests: every error kind is non-gateway, has the expected code, JSON body and the CORS header). 18/18 pass.
- Deployed: only ig-profile.service restarted on Oracle (NI 19, batch class). Tunnel untouched (running since 00:42 UTC, same URL). gh-pages republished (build "built").
Verified from outside (Instabox -> public tunnel, Origin https://icemanbuilds.github.io):
- instagram.com/instagram/ -> HTTP 422, access-control-allow-origin set, {"error":"The site refused the capture (HTTP 429).","kind":"blocked","host":"www.instagram.com","siteStatus":429,"loginWalled":true}
- no-such-host-zz9.example.com -> HTTP 424 {"kind":"unreachable","error":"That site name does not resolve."}
- httpbin.org/status/404 -> HTTP 422 {"kind":"site-error","siteStatus":404}
- httpbin.org/delay/10 -> HTTP 408 {"kind":"timeout"}
- rate limit -> HTTP 429 JSON with CORS (passes the tunnel intact)
- Live Pages app in headless Chromium at 390 wide, pasted https://www.instagram.com/natgeo/: shows "Instagram blocks automated capture" with Add photos instead / Open settings / Back to profile, no page errors. Screenshot: docs/screens/bugfix-1/instagram-phone-message.jpg

## ROUTES_2 (2026-12-06, done and verified)
Instagram import routes, all in the browser, nothing new on Oracle, no LLM, and they work with the capture service down.
- instagram.com address: no capture request. Shows "Instagram blocks automated capture. Bring your profile in another way:" with screenshots, data export, bookmarklet (experimental) and Add photos instead. Other blocked sites keep the BUGFIX_1 messages.
- import.html, "Bring a profile in":
  - Screenshots: public/js/gridcut.js (background colour, picture band, equal three-column gutters, gutter rows, partial rows dropped; header = top of the first screenshot; avatar = largest disc-shaped blob). Drag and nudge editor per screenshot (grid / one post / skip). Repeated tiles across overlapping screenshots are skipped by colour thumbnail (same tile scores 1-2, different tiles 24 or more, threshold 8).
  - Data export ZIP: public/js/zip.js (own reader: stored, deflate via DecompressionStream, ZIP64) + public/js/igexport.js (JSON and HTML layouts, current and older folders, mojibake repair, profile/bio/link/avatar, follower and following counts, carousels, reels, videos with a still frame). Tested on synthetic exports only (scripts/make-synthetic-export.js), not on a real export; the README says so.
  - Bookmarklet (experimental): built at runtime, reads the user's own open profile tab, hands the data over with window.open + postMessage. The receiver accepts only instagram.com origins and data: images or https cdninstagram/fbcdn links. Pictures that cannot be copied are kept as links (they expire); pages that may show them send no referrer. It never asks for or touches passwords or cookies.
- Privacy note in the README: everything stays in the browser.
- Tests: tests/igexport.test.js (5, Node) and tests/import.browser.test.js (6, headless Chromium: grid detection on phone/dark/desktop screenshots, screenshot import with dedupe, both export layouts, the Instagram chooser, the bookmarklet handoff with and without CORS). npm test 29/29.
- Published: main pushed, gh-pages republished (build "built").
- Verified on the live Pages app at 390 and 1440 (scripts/verify-routes.js, docs/screens/routes-2/): chooser with 0 capture requests; screenshot import 9 posts (6 repeats skipped), header and avatar set; export import reel, carousel 2, video, photo, carousel 3, photo, 128 followers; bookmarklet 9 posts handed from https://www.instagram.com to https://icemanbuilds.github.io. No page errors.
- Not tested: real Instagram screenshots, a real export, the bookmarklet on the live instagram.com site.

## REFINE_2 (2026-12-07): simpler to use and understand
REFINE_1 was stopped before any of its work was committed; REFINE_2 replaced its direction. Notes, skill use (frontend-design followed; EasyUI not usable without React or new installs, so applied by hand), what changed and what is not verified: docs/refine-2.md.
- One screen (index.html, js/app.js, css/app.css). The start state has one action, "Add your photos" (pick or drag in). "Or paste a web page link", "Import from Instagram" and "look at an example" sit below it, smaller.
- Photos show at once in a phone-shaped profile. Reorder by drag (mouse), long press (touch) or keyboard (Space, arrows). Tap a photo to move, crop (drag plus zoom), show as post/reel/video, replace or remove it. Username, name, bio and counts are edited in place. Undo covers every change, and removed photos' images are kept while an undo step needs them.
- One-line errors with the next step; designed empty and waiting states; 44px targets; bottom thumb bar on phones; phone centred with actions beside it at 1440; light and dark.
- Import from Instagram: each route is one line that opens when tapped, screenshots recommended. Settings is reached from More, in plain wording. profile.html forwards to the new screen.
- Tests 36/36 (new tests/app.browser.test.js, 7 tests). No LLM, nothing spent, nothing new on Oracle.
- Published: main pushed, gh-pages republished (build "built"). Verified on the live Pages app: scripts/verify-refine2.js (390: start, photos added 9 tiles, tile options, header edit saved, import, error line; 1440: start and grid; dark grid; no page errors, no horizontal overflow, no loading states), and scripts/verify-routes.js re-run on the new screens (screenshot import 9 posts, export import 6 typed posts, bookmarklet 9 posts, Instagram link gives 0 server requests). Screens: docs/screens/refine-2/.
- Not verified: real users, physical phones (touch drag was synthetic), screen readers, the plain-contenteditable fallback in older Firefox. See docs/refine-2.md.
