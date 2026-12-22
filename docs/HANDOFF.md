# Handoff (22 December 2026)

## State

- Local `main` includes the dependency fixes in `6531dda`, based on `9352e97`.
- API: auth, users, leads, notes, tasks (with `leadId` filter), lead statuses, call sync, excluded numbers.
- Live API: https://mergedialix.onrender.com (Render).
- Web: login, token refresh, lead list and filters, create/edit, lead detail with notes, tasks and reassign.
- Admins can open Members at `/dashboard/members` to search and filter accounts, add or edit members, assign reps to managers, and deactivate accounts. The web release in `516c367` passed 22 tests, typecheck and production build.
- In `3772c62`, admins can send or resend an invitation email from Members for active accounts with an email and no password. They can also create a link to share privately. Account reactivation is unavailable in the dashboard.
- For email delivery, configure Render with `RESEND_API_KEY`, a verified sender email in `INVITATION_FROM` and `INVITATION_WEB_ORIGIN=https://mergedialix.vercel.app`. Disable link tracking for invitations. The API limits each admin to 30 email requests per 15 minutes. Queued means Resend accepted the request. If sending is unconfirmed, copy the same link instead of generating a replacement.
- The member opens `/invite` using the full link, enters the invited email, sets a first password and signs in. Links work once for 24 hours. Replacement, deactivation or a change to email, phone or role invalidates the old link.
- All 271 API tests across 19 suites and 24 web tests passed. API and web typechecks, both builds and the API smoke test passed. Browser checks used simulated API responses. Real email delivery remains unverified.
- Full and production-only npm audits reported zero findings. The full audit previously reported 4 critical and 19 moderate findings.
- Jest 30 and ts-jest are root development dependencies. Keep the glob and test-exclude overrides until upstream versions support patched releases. Recheck audit and coverage before removing them.

## Run the web app (PowerShell, port 3000)

    $env:NEXT_PUBLIC_API_URL = 'https://mergedialix.onrender.com'; npm run dev -w web

This uses the live database, so name test records clearly.

## Unified dashboard preview (feat/unified-dashboard, pending merge)

This worktree combines lead search, deletion, timeline, CSV import, the follow-up calendar and team reports.
The overview reads GET /api/v1/reports/dashboard every 20 seconds. Counts and upcoming tasks follow
the caller's role and company scope. Calls use seven IST calendar days, including today.
Use a matching API build for the preview. The live deployment above has not been updated.
The integrated test run passed 260 API tests and 15 web tests.

## CSV import (feat/lead-csv-import, pending merge)

- Open Leads → Import CSV. Use UTF-8 CSV with a header, up to 1 MiB, 500 data rows and 50 columns.
- The browser maps and validates rows, then sends up to 10 per request to POST /api/v1/leads/import.
- Keep the tab open. Completed rows persist. Re-uploading skips existing normalized primary phones within the company.
- BullMQ and Redis background imports are deferred. There is no worker or server-side job resumption.
- Run the CSV tests from the repository root with `npx ts-node --project tsconfig.base.json web/tests/lead-csv.test.ts`.

## Next

Verify email delivery with an authorized test recipient after configuring Resend on Render.
