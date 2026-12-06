# Skills used

Checked in `~/.codex/skills`, `~/.agents/skills`, `~/.claude/skills`, `/data/workspace/agent-skills` and the slash-command list.

| Skill asked for | Found | Used how |
| --- | --- | --- |
| `/easyui` | Yes, `~/.codex/skills/easyui` (also linked for Claude) | Read in full. Not installed into the app: EasyUI components are React + Tailwind + framer-motion installed through the shadcn CLI, and the skill says to propose that setup before installing and to drop a component that cannot fit. This product is a no-build static folder (it must run from GitHub Pages and offline), so no component was used. Ideas kept from its customisation checklist: states (loading, empty, error), reduced motion, 375px check, keyboard-only check. |
| Anthropic `frontend-design` | Yes, `~/.codex/skills/frontend-design` | Followed: grounded the look in the owner's design brain, wrote a token plan (DESIGN.md), avoided the listed defaults (cream + terracotta, all-caps eyebrows, numbered markers, arrow-suffixed buttons, card grids), one bold element per page (the halftone sun), screenshots reviewed at 390 and 1440. |
| `/antislop` (core) | Yes, `~/.codex/skills/antislop` | Mode: **during** (session choice: the owner named `/antislop` in the build brief for new UI; no saved preference exists at `~/.config/antislop/settings.json`). Design read and dials in DESIGN.md; delivery gate summary in DESIGN.md and REPORT.md. |
| `antislop-ui`, `antislop-copywriting`, `antislop-human`, `antislop-layoutmobile` | Yes | Applied: palette capped at three cores plus an accent, purpose-written shadows and blur, no em dashes (enforced by `npm run check`), plain CTAs ("Capture this page", "Add photos", "Export setup"), computed contrast, 44px tap targets, three layout states for the landing page, no horizontal overflow (asserted in `scripts/verify.js`). |
| `antislop-code` | Yes | Comments kept to the ones that explain why (SSRF pinning, line-safe cuts, padding slices to 3:4). |

Also used: `playwright-cli` knowledge for headless verification (scripts use `playwright-core` directly).
