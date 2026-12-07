# REFINE_2: simpler to use and understand

Request (the owner, 7 Dec 2026, via Instinct): "Make it simpler to work and understand, work from first principles with for users /easyui and /Anthropic frontend design". This replaced the direction of REFINE_1. No REFINE_1 work had been committed, so nothing from it was carried over.

## Skills used

- **frontend-design** (Anthropic's frontend design guidance) is installed at `~/.claude/skills/frontend-design` and was followed: grounding in the subject, one bold element, a deliberate type pair, a restrained palette, plain user-facing copy, a plan reviewed against generic defaults before building, and screenshots to critique the result.
- **easyui** is installed at `~/.claude/skills/easyui`. It is a React + Tailwind component library installed through the shadcn registry. This app is plain HTML, CSS and JavaScript with no build step, and the brief said not to install anything new, so **no EasyUI components were used**. Its customisation checklist was applied by hand: project tokens instead of raw colours, focus-visible states, reduced motion, and checks at phone and desktop widths with the keyboard.

## First principles

1. **The single job:** see how your Instagram profile grid will look. **Who:** a creator, on a phone.
2. **One screen, one next step.** The start screen has one large action, "Add your photos" (pick from the gallery or drag in). "Or paste a web page link" sits below as a quieter text button. "Import from Instagram" and "look at an example" are small links. The old four-way chooser is gone.
3. **Show the result at once.** Picked photos appear straight away in a phone-shaped profile, newest first. Drag to reorder (long press on touch). Tap a photo for its options: move earlier or later, crop (drag plus zoom), show as post, reel or video, replace, remove. The username, name, bio and follower and following counts are edited where they appear.
4. **Plain language.** "Capture", "ZIP", "bookmarklet", "setup file" and "service" are gone from the main screen. Errors are one line that says what happened and what to do next, for example "That page took too long to open. Try again, or try a lighter page." and "Instagram doesn't let other sites read its pages. Import from Instagram instead". The empty grid shows "No photos yet" with an Add photos button. While a web page is turned into posts, a placeholder grid and a time estimate are shown. Undo covers every change: remove, reorder, crop, type, header edits, start over and opening a saved copy.
5. **Touch first.** Every target is at least 44 px. On phones the actions sit in a bottom thumb bar: Undo, Add photos, More. Layout checked at 360 to 430 px wide; at 1440 px the phone preview is centred with the actions beside it.
6. **Accessibility.** Native buttons, labels and inputs; a visible focus ring; `aria-live` announcements for moves; keyboard reorder (Space picks a photo up, the arrow keys move it, Space drops it, Escape cancels; Enter opens its options); `prefers-reduced-motion` turns off the sheet animation and the waiting pulse; contrast as in DESIGN.md (ink on paper 15:1, secondary text 7.6:1).
7. **Visual design.** Point of view: a clear morning sky over a phone. The halftone sun is the one bold element: it rises behind the "Add your photos" button. Everything else stays quiet so the photos carry the screen. Type pair: Hedvig Letters Serif for the few headlines, Hedvig Letters Sans for everything else; the phone preview uses the system font, like the app it imitates. Palette: paper `#F6FAFD`, ink `#19213D`, sky `#B7E3FB`, sun `#FFD38A` (dots `#F59E3B`), line `#CFDCEA`. Spacing scale: 4, 8, 12, 16, 24, 32, 48, 64. Dark mode follows the system: night paper `#0E1430` with a black phone preview. Checked against the generic defaults listed in the skill: no cream and terracotta, no purple gradient, no card grid, no all-caps labels, no arrows appended to links.
8. **Constraints kept.** No LLM, nothing spent, nothing new on Oracle. The web page and Instagram routes still work; they are one level deeper.

## What changed

- `public/index.html`, `js/app.js`, `css/app.css`: the new single screen (start, grid, tile options, More, link sheet, toast with Undo). These replace `profile.html`'s preview and the old landing page (`js/profile.js`, `js/landing.js`, `css/profile.css` and `css/landing.css` were removed).
- `public/profile.html` now forwards to `./`, so old links (`?url=`, `?imported=`) keep working.
- `js/store.js`: images an undo step still needs are kept out of the cleanup (`Store.hold`), so a removed photo can come back.
- `import.html`: renamed "Import from Instagram". Each route is now one line that opens when tapped, with screenshots recommended and open by default. Plain wording ("download file", "bookmark button"). Imports return to the grid.
- `settings.html`: now reached from More as "All settings". Its navigation is a single "Back to your grid" link, "Setup file" became "Saved copies" and "Capture service" became "Web page grids".
- `img/sample-phone.jpg`: re-rendered from the new preview (`scripts/make-phone-shot.js`).
- Tests: `tests/app.browser.test.js` (7 headless Chromium tests: one-action start, inline header edit, mouse drag with undo, long-press touch drag, keyboard reorder, tile options with one-step undo and remove with undo, one-line error). The import tests were updated for the new entry points. `scripts/verify.js` and `scripts/verify-routes.js` were updated; `scripts/verify-refine2.js` takes the screenshots below.

## Screenshots

Taken from the live GitHub Pages site by `scripts/verify-refine2.js`, in `docs/screens/refine-2/`:

| | |
| --- | --- |
| Start, 390 | `01-start-390.jpg` |
| Photos added, 390 | `02-photos-added-390.jpg` |
| Tile options, 390 | `03-tile-options-390.jpg` |
| Header edited in place, 390 | `04-header-edit-390.jpg` |
| Import from Instagram, 390 | `05-import-390.jpg` |
| Error line, 390 | `06-error-390.jpg` |
| Start, 1440 | `07-start-1440.jpg` |
| Grid, 1440 | `08-grid-1440.jpg` |
| Grid in dark mode, 390 | `09-grid-dark-390.jpg` |

## Not verified

- No real person has tried it yet. "Understood in seconds with no instructions" is a design goal, not a measured result; a five-minute hallway test with two or three creators would check it.
- Touch drag was tested with synthetic touch events in headless Chromium, not on a physical iPhone or Android phone. iOS Safari's long-press callout and scroll behaviour in particular need a real device.
- `contenteditable="plaintext-only"` falls back to plain `contenteditable` with paste stripped to text where unsupported (older Firefox); this fallback was not tested.
- Screen reader output (VoiceOver, TalkBack) was not checked, only the markup and live-region text.
- Widths 360 and 430 were checked visually during the build, but no screenshots were saved for them.
- The grid-detection test screenshots in `tests/fixtures/screens/` still show the pre-REFINE_2 preview. They test the detector, not the app's look, so they were left as they are.
