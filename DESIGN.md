# Design notes

Two visual systems live in this app, on purpose:

1. **Profile preview** (`profile.html`): a faithful copy of the mobile and desktop web profile layout, because that was the request ("a 1:1 copy ... shows the grid"). It uses the platform's measurements (935px column, 3:4 tiles, 2px/4px gaps, 77/150px avatars, 12px tab labels, system font stack with Roboto loaded for Linux and Android). It does **not** use the platform's logo, wordmark or icon files: the product name is set as text and every icon is drawn in `public/js/icons.js`.
2. **Landing and settings** (`index.html`, `settings.html`): Clearday's own "nice day" theme, built from the owner's design references.

## Design read

Reading this as: a product landing and an editing screen for people planning a profile grid, in a sunny, airy editorial style, dial **ENERGY 2 / RHYTHM 2 / MOTION 1**.

- ENERGY 2: one large serif headline and one illustrated sun; everything else is quiet.
- RHYTHM 2: sections change composition (split hero, copy plus capture figure, definition list, two-column table) but share one grid and spacing scale.
- MOTION 1: hover and focus states only. The only animation is the capture spinner and the story progress bar, both answering an action.

## Palette (core 3 + 1 accent)

| Token | Hex | Role | Source |
| --- | --- | --- | --- |
| sky | `#B7E3FB` `#ABE0FD` `#B7CAFA` | hero and settings sky band | "Cloud Line, 2 km" gradient panel, @yasirahmadnoori, x.com/yasirahmadnoori/status/2128046718034084282 |
| sun | `#FFD38A`, accent `#F59E3B` | halftone sun motif, icon | "07 Sunset Diamond" halftone card, gr8r color lab via @zahragr8r, x.com/zahragr8r/status/2128709793938600437 |
| ink | `#19213D` | text, primary buttons | "Ruri (lapis lazuli)" strip, @rubenhume, x.com/rubenhume/status/2127897375889076346 |
| paper | `#F6FAFD` | page background | derived: white with a trace of the sky, chosen instead of cream so the page reads as daylight, not parchment |

Sample images (`public/img/sample`) are drawn by `scripts/make-samples.js` using stops from the same sources plus "Sunrise", "Cruising" (yasirahmadnoori), "Seiji", "Kohaku", "Benibana", "Koke", "Hinoki" (rubenhume) and "Ocean Dither", "Indigo Grid" (zahragr8r). No image file from the design-ideas repo is copied into this product.

## Type

- **Hedvig Letters Serif** for headings and the wordmark; **Hedvig Letters Sans** for body. Reason: the serif specimen sheet saved in the design brain (@kadircalik, x.com/kadircalik/status/2127327070309200037) shows open, friendly letterforms that read warm without the usual high-contrast "editorial" serif, and the sans sibling keeps one voice. Loaded from Google Fonts (SIL Open Font License); system serif/sans fall back offline.
- Scale: 96/54/34/26/17/15/14px on desktop, stepping down with `clamp()` on phones.

## Layout

- Landing hero: copy left, phone right, standing on the "horizon" where the sky fades to paper. The layout idea (big serif headline over a soft colour field, single input as the call to action) follows the "Croma" hero in @daman76752's founder carousel (x.com/daman76752/status/2127379622732108285), as the owner asked for close recreation of good layouts; colours, copy and imagery are our own.
- "Cuts land between lines" pairs a short explanation with a real capture of the bundled test article, because the slicing is the product's one unusual idea and is best shown, not described.
- "Then make it yours" is a definition list with ruled tops instead of feature cards: the four actions are equal in weight, so a card grid would add nothing.
- "What stays where" is a two-column table because the content is a literal comparison.
- Settings: a sticky section index on desktop that becomes a horizontal chip row on phones; posts editor in a dialog that becomes a bottom sheet on phones.

## Identity motif

The **halftone sun**: dots shrinking towards the rim, drawn with CSS gradients (`.sun` in `day.css`). It appears large in the hero, small beside the wordmark, in the favicon, and in every sample image. The technique comes from the halftone references in the design brain (gr8r cards; @imsethidev and @alimdesigner_ halftone backgrounds), redrawn from scratch.

## Decisions and reasons (antislop R-31)

- Light theme only on landing/settings: the brief is literally a "nice day" theme; a dark variant would contradict it. The profile preview follows the system light/dark setting like the platform it imitates.
- One generous radius (pill) only on the hero address box, the primary action; buttons 8px, cards 14px.
- Shadows: only the phone in the hero (it stands above the horizon) and the editor dialog (it floats above the page).
- Backdrop blur: only the sticky top bar, so content stays legible under it.
- No statistics, testimonials, logos or FAQ: there is no real data for them.
- Icons are drawn for this project, each matching its action (house, magnifier, clapper for reels, bookmark, tag).

## Antislop delivery gate (summary)

Hard gate: no em dashes in shipped text (`npm run check` enforces it); no horizontal overflow at 390 or 1440 (asserted by `scripts/verify.js`); no numbers without a source (follower counts are hidden until the user types them); no fabricated testimonials; avatar is the site's own icon or initials; every nav item has a destination; empty, loading and error states exist on every data view; every control is a native button, link or input with a visible focus ring; dialogs close with Escape. Contrast (computed with the WCAG formula): ink `#19213D` on paper 15.1:1, secondary `#44506F` on paper 7.6:1, white on ink 15.8:1, focus ring `#3E60BC` on paper 5.6:1, error `#A3253A` on white 7.3:1. On the profile page, muted `#737373` on white is 4.7:1. One deliberate deviation from the copied layout: the platform's button blue `#0095F6` gives white text only 3.2:1, so buttons use `#0074CC` (4.8:1).

## REFINE_2 (7 Dec 2026): one screen

The landing page, the profile preview and the editor became one screen (`index.html`): a start state with one large action, then the grid in a phone-shaped preview with a bottom thumb bar (Undo, Add photos, More) on phones and an action column beside the phone at 1440. Reasons, rules and what is not verified: [docs/refine-2.md](docs/refine-2.md). The sky, sun and ink palette, the Hedvig pair and the halftone sun are unchanged. The sun is now the single bold element, rising behind "Add your photos". The light-only rule for Clearday's own pages was dropped: the new screen follows the system light or dark setting. Import and Settings keep the light theme and are secondary pages.
