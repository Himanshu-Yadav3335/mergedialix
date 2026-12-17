# Handoff (17 December 2026)

## State

- `main` is at `2b0d787`.
- API: auth, users, leads, notes, tasks (with `leadId` filter), lead statuses, call sync, excluded numbers.
- Live API: https://mergedialix.onrender.com (Render).
- Web: login, token refresh, lead list and filters, create/edit, lead detail with notes, tasks and reassign.
- Last full API test run: 239 passing.

## Run the web app (PowerShell, port 3000)

    $env:NEXT_PUBLIC_API_URL = 'https://mergedialix.onrender.com'; npm run dev -w web

This uses the live database, so name test records clearly.

## Not built in web

Lead delete, CSV import, timeline, name search, team overview.

## Next

Not decided. Compare `docs/PRD.md` with the build order in `CLAUDE.md` and propose a slice.
