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
