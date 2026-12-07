# End-to-end screenshots

Taken by `scripts/verify.js` from an Instabox VM (a different network from the capture server), against the public GitHub Pages site and the public capture endpoint, at 390 x 844 (phone, 2x) and 1440 x 1000 (desktop). Log: `verify-log.txt`.

Captured pages, shown here only as test evidence: quotes.toscrape.com (a public scraping sandbox), en.wikipedia.org/wiki/Sunrise and developer.mozilla.org/en-US/docs/Web/HTML (text under CC BY-SA), commons.wikimedia.org (freely licensed media). Their content belongs to their authors.

## routes-2: Instagram import routes

Taken by `scripts/verify-routes.js` against the live GitHub Pages site at 390 x 844 (phone, 2x) and 1440 x 1000 (desktop). Log: `routes-2/verify-log.txt`. All pictures are the project's own drawn samples. The screenshot import uses rendered screenshots of the bundled sample profile, the export import uses the synthetic export in `tests/fixtures/`, and the bookmarklet runs on a synthetic stand-in page served at an instagram.com address inside the test browser. None of them is a real Instagram account, export or page. The colour bars are the ffmpeg test pattern used as the synthetic video.

## refine-2: the simplified one-screen app

Taken by `scripts/verify-refine2.js` against the live GitHub Pages site: 390 x 844 (phone, 2x) for start, photos added, tile options, header edited in place, Import from Instagram and the error line; 1440 x 1000 for start and the grid; plus the grid in dark mode at 390. Photos are the project's own drawn samples, and "Asha Rao" is a made-up name typed by the script. Log: `refine-2/verify-log.txt`. The routes-2 screenshots were retaken on the same day against the new screens.
