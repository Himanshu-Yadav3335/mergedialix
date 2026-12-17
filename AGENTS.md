# Instructions for Codex

Before any task, read `CLAUDE.md` (stack, non-negotiable rules, conventions; it applies to you too)
and `docs/HANDOFF.md` (current state). Requirements are in `docs/PRD.md`.

## Working rules

- Give a short plan and wait for "go" before editing.
- One slice per branch. Never work directly on `main`.
- Never commit, push or merge. Never run `git reset`, `git restore`, `git clean` or `git checkout -- <file>`.
- Do not read or edit `api/.env`.
- Never delete, skip or weaken a test or assertion.
- Do not touch `tenant.plugin.ts` or `tenant-context.ts` without asking.
- No new dependencies without asking.
- Keep replies short, in numbered steps. Give git commands as one PowerShell block.

## Checks before reporting

API or shared changes:

    npm run typecheck -w api
    npx tsc -p api/tsconfig.test.json
    npm test -w api
    npm run build -w api
    npm run smoke -w api

Web changes:

    npm run typecheck -w web
    npm run build -w web

Report: files changed, test count before and after, assumptions, anything not verified.
After a slice is merged, update `docs/HANDOFF.md`.
