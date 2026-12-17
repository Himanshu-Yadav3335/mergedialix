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

Lead delete, name search. Timeline and team overview are on separate feature branches.

## CSV import (feat/lead-csv-import, pending merge)

- Open Leads → Import CSV. Use UTF-8 CSV with a header, up to 1 MiB, 500 data rows and 50 columns.
- The browser maps and validates rows, then sends up to 10 per request to POST /api/v1/leads/import.
- Keep the tab open. Completed rows persist. Re-uploading skips existing normalized primary phones within the company.
- BullMQ and Redis background imports are deferred. There is no worker or server-side job resumption.
- Run the CSV tests from the repository root with `npx ts-node --project tsconfig.base.json web/tests/lead-csv.test.ts`.

## Next

Not decided. Compare `docs/PRD.md` with the build order in `CLAUDE.md` and propose a slice.
