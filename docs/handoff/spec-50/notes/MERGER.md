# Merger guide: spec #50
S = <repo>/docs/handoff/spec-50 in the main checkout (branch handoff/spec-50), as an absolute path
1. Integration worktree: <repo>/.claude/worktrees/integration, branch integration/spec-50-identidade-visual (no node_modules). It must be clean. The ticket branch lives in its slot worktree.
2. Read $S/issues/<n>.md and $S/notes/DECISIONS.md, then the diff integration..ticket. Look for: criteria not really met, scope creep, raw colors, weakened or skipped tests, secrets or stray files, migrations not registered. Small clear defects: fix them on the ticket branch in the slot. Anything larger: do not merge, report it.
3. If the integration tip is an ancestor of the ticket branch, the ticket's tree is what gets merged and its reported gate stands: do not re-run it unless you changed code (then run the affected checks).
   If the tip moved: in the slot, merge it into the ticket branch, resolve keeping both tickets' intent, install and rebuild packages if needed, and run `pnpm lint && pnpm type-check && pnpm test` (timeout 600000) plus test:db when SQL or migrations are involved.
4. In the integration worktree: `git merge --no-ff ticket/<branch>` with the message "Merge branch 'ticket/<branch>' into integration/spec-50-identidade-visual" and the trailer the attribution line configured for the session. Confirm with `git diff --stat ticket/<branch>` that the trees are equal.
5. Never push, close issues, delete branches or touch the main checkout, other slots, containers or processes.
Report in at most 10 lines: merge sha, what you verified or changed, concerns.
