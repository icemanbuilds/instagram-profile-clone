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
