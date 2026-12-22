# Implementer guide: spec #50

S = <repo>/docs/handoff/spec-50 in the main checkout (branch handoff/spec-50), as an absolute path
Read $S/notes/DECISIONS.md too: it settles open questions.
Spec: $S/issues/50.md. Tickets: $S/issues/<n>.md. Exploration notes: $S/notes/*.md.

## Where you work
- Only in your slot worktree: <repo>/.claude/worktrees/slot-<a|b>. Never edit the main checkout, the other slot or the integration worktree.
- Integration branch: integration/spec-50-identidade-visual. Ticket branch: ticket/<n>-<slug>.
- First: `git status` must be clean; confirm HEAD is based on the integration tip. If the branch does not exist, create it from that tip. If it exists with no commits of its own, reset it onto the tip. Never discard commits or changes you did not make: stop and report them.
- After switching branches: `pnpm install --frozen-lockfile --prefer-offline` if the lockfile changed, then rebuild shared packages (`pnpm exec turbo run build --filter='./packages/@ged/*' --concurrency=2`). Rebuild again when you change @ged/types, utils or database: api and web read their dist.
- Read AGENTS.md, GLOSSARY.md, docs/adr/0002 and 0004, and the CLAUDE.md of each package you touch.

## Building
- Call the Skill tool with `mattpocock-skills:tdd` before writing code. The test seams are already agreed in the spec's "Testing Decisions"; do not ask for confirmation.
- Stay inside the ticket. Do not implement "Out of Scope" items or other tickets. Note leftovers in your report.
- Components stay below about 250 lines, no `any`, no raw colors, UI copy in PT-BR.
- Migrations: new file plus registration as packages/@ged/database/CLAUDE.md says, timestamp above the latest, idempotent. The other slot may add one too; use 1782950450000 + ticket number * 1000.
- Commit on your ticket branch in small conventional commits (the user asked for this workflow). End messages with: the attribution line configured for the session
- Never push, open PRs, or comment on or close issues.

## Runtime (isolated per slot)
`bash $S/slot.sh <slot> <cmd>`:
- `api`, `web`: foreground dev servers; start them with run_in_background, logging to $S/<api|web>-<slot>.log. Ports: a = web 3100, api 3433; b = web 3200, api 3533.
- `run <cmd...>`: runs at the slot root with DATABASE_URL, TEST_DATABASE_URL, BASE_URL and SEED_ADMIN_* set. Use it for Playwright and test:db.
- `stop`: kills only this slot's node processes. `resetdb`: recreates this slot's database; the API migrates and seeds it at start.
- Login: visual@ged.local / Visual-Slot-2026! (SUPER_ADMIN, created shortly AFTER the API starts listening, so wait for the login to succeed, not for the port).
- Never touch the databases ged_systa or ged_systa_test, the bucket ged-conteudos, containers, .env files, or processes that are not this slot's.

## Checks: full coverage, no wasted time
- RAM is scarce (32 GB shared by 2 slots). In one slot, never run Jest, type-check, lint, build or Playwright at the same time as each other. Stop the dev servers before the full gate.
- While iterating, run only the spec in focus and the visual check only on the routes you changed.
- Wait on a condition (server answers, log line, process exit) with a deadline and failure detection, never a fixed sleep. Do not poll background tasks.
- No --watch. Never weaken, skip or delete a check to pass it. If a failure looks pre-existing, prove it on the integration tip.
- Final gate, once, after merging the integration tip into your branch: `pnpm lint && pnpm type-check && pnpm test` at the slot root with a timeout of 600000, plus test:db if you touched SQL or migrations, plus the strict visual check on every changed screen (both themes, RED and GED, 375/768/1024/1440).
- OPEN the screenshots with Read and look at them: contrast on gradient or glass, overlap, clipping. Interactive controls need a real Playwright click.

## Finishing
1. Merge the integration tip into your branch, resolve conflicts, rebuild packages, run the final gate.
2. Leave the worktree clean, with everything committed and the slot's dev servers stopped.
3. Report in at most 25 lines: branch and head sha, each acceptance criterion met or not with its evidence, exact results of the checks, leftovers. Say plainly what failed or was not run.

## Learned in #51
- Visual check: apps/web/test/e2e/VISUAL.md. Filters VISUAL_ROUTES (trailing * allowed), VISUAL_MODES, VISUAL_WIDTHS, VISUAL_THEMES; VISUAL_STRICT=1 fails on contrast and side-scrolling. One run at a time per slot. A full run takes about 8 min, so filter to your screens.
- Known strict failures at the baseline are listed in VISUAL.md. Do not add any; fix those on screens your ticket changes, and update the list.
- The harness does not open dialogs or menus, or check hover and clipped text: cover yours with a real-click Playwright test and a screenshot you look at.
- New app pages must be added to the harness catalogue (a Jest test enforces it).
- Fixtures: notes/FIXTURES.md. Run the fixture scripts only through `slot.sh <slot> run`.
- The API allows 5 logins per minute: reuse the saved session.
- auth.e2e has 2 failures that predate this spec (it expects login to land on /).

## Learned in #52
- Tokens and utilities (gradient, glass, sidebar, radii, motion) are documented in apps/web/CLAUDE.md. Read it before styling. Buttons are pills; tables, lists and long forms stay solid.
- axe cannot judge chart text or text over real gradient or glass: VISUAL.md lists what it leaves inconclusive. Use the tested text tokens there and look at the screenshots.
- Windows transparency is off on this PC, so glass shows solid. To see it, emulate prefers-reduced-transparency: no-preference through CDP Emulation.setEmulatedMedia.
- After your last code change, re-run the checks that change could affect. Evidence from before it does not count.
- Two slots now run in parallel: check free RAM before the full gate, and if it is under 5 GB wait for it to recover instead of running anyway.

## Learned in #53 and #58
- Dialogs: follow the recipe under "Janelas" in apps/web/CLAUDE.md. Popovers use usePopover. Never write your own backdrop, focus trap or Esc handling.
- A failed submission keeps the dialog open with what was typed.
- Playwright: never overlap two runs in one slot; results get mixed. Remove temporary specs and pages before committing.
- 375 px captures of logged-in screens from before 25fe5f1 are not valid: the open menu covered them.

## Learned in #54 and #59
- Stage files by name, never `git add -A` or `git add .`.
- Both fixed sidebars are always in the HTML and CSS shows one: component tests must search inside one of them.
- usePopover accepts { side: 'right' }; tooltips are components/ui/tooltip.tsx.
- If a permission check denies one of your commands, do not look for another way to do the same thing: report it.
- Put temporary specs under scratchpad, not in the repo, when they can run from there.

## Learned in #61
- Tables: follow the recipe under "Tabelas" in apps/web/CLAUDE.md (ListTable, ActionMenu). Put badges or controls in a column's `note`, never inside the row link.
- A Playwright screenshot taken before hydration gives a false hydration warning on checkboxes (caret-color). Colours animate after a resize: wait for them to settle before capturing.

## Learned in #56 and #60
- Work screens read the department only from use-active-department. Put it in every query key. Work screens remount when it changes.
- e2e login enters the first department, or E2E_DEPARTMENT (by name), and fails loudly. Fixtures hold most items in Financeiro.
- Failed requests keep confirmations and dialogs open.
- Commit each slice as soon as its focused specs pass: usage limits can stop you at any time.
