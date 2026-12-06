# PROGRESS (Claude, taking over from Codex)

Updated: 2026-12-06 (UTC)

## Status
- [x] Read HANDOFF_CLAUDE.md, BRIEF.md, BRIEF2.md, BRIEF3.md, Codex commit + uncommitted work, verification2 screenshots
- [x] Read skills: easyui, frontend-design, antislop (+ui, copywriting, human, layoutmobile); design-ideas repo
- [x] Rewrite capture engine (line-safe cuts, carousels from page bands, hidden overlays)
- [x] Rewrite browser app: landing, profile, settings (IndexedDB, export/import, offline)
- [x] Tests + CI (11 tests pass locally)
- [x] Local verification at 390 / 1440 on 4 URLs (books, quotes, wikipedia, gov.uk): all pass
- [ ] Secret/history audit, then public repo + Pages
- [ ] Oracle: deploy capture endpoint (nice 19, capped memory), https URL
- [ ] External end-to-end verification, docs/ screenshots, REPORT.md

## Notes
- Oracle already has Codex's `ig-profile` (port 8810) and a quick-tunnel unit. I will replace them with the new build at the end.
