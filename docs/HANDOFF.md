# Handoff (1 January 2027)

## State

- Billing diagnostics in `64de936` show the current workspace's test status at `/dashboard/billing`. Only admins of the selected workspace see Razorpay configuration issues. Recheck settings reads the API configuration after a Render deployment. It does not validate credentials with Razorpay or initiate checkout.
- API tests increased from 338 to 341 and web tests from 60 to 62. All passed along with type checks, both builds and API smoke. Local Chrome checks with simulated accounts covered 320–1440 px, read-only rechecks, workspace isolation and rep access. The deployed configuration and end-to-end Razorpay checkout remain unverified.

- Billing pilot in `119a4c1` adds `/dashboard/billing` for admins and `/api/v1/billing`. See `docs/BILLING.md` for setup and recovery. Only select a dedicated test workspace. Setting BILLING_TEST_COMPANY_ID restricts Growth features immediately, even without working credentials. Live payments are disabled.
- API tests increased from 333 to 338 and web tests from 58 to 60. All passed with type checks, both builds and API smoke. Chrome checks with simulated data covered 320–1440 px, annual pricing, checkout creation and rep restrictions. Razorpay sandbox payments, webhook delivery, provider invoices and production deployment remain unverified.

- Workspace setup layout in `2a5e3c4` adds a full-width welcome banner, responsive checklist, progress ring and quick links at `/dashboard/welcome`. The Android shortcut expands the existing instructions. No API changes.
- All 58 web tests, type checking and the production build passed. Local Chrome checks used simulated data at eight widths from 320 to 1440 px and covered profile editing, retry, completion and rep access. Signed-in production verification remains pending.

- Guided onboarding in `8485263` adds an admin checklist at `/dashboard/welcome` and authenticated GET and PATCH handlers at `/api/v1/workspace-setup`. Admins can rename their company. Progress reflects the current company name, a teammate with credentials or a valid invitation, a lead, a linked call and a pending or completed task. Android installation remains pilot-based.
- API tests increased from 330 to 333 and web tests from 55 to 58. All passed along with type checks, both builds and API smoke. The API suite used cached MongoDB 8.3.16. Local Chrome checks used simulated data at 320–1440 px. Signed-in production verification remains pending.

- Pricing in `5e6762d` adds `/pricing` and a shared footer across Home, Pricing, About, Careers and Contact. Starter and Growth estimates use INR 299 and 499 per user per month, with ten months charged annually. Enterprise is quoted individually. Requests use the existing Sales & demos contact flow. No payments or plan enforcement were added.
- Web tests increased from 50 to 55 and all passed, along with type checking and the production build. Local Chrome checks covered the footer at 320–1440 px and quote requests with simulated delivery. Live email delivery for pricing enquiries remains unverified.

- Attendance in `8227c15` adds `/dashboard/attendance` with one shift per IST day, breaks, monthly calendars, team reports and CSV exports. The weekday schedule is 9 am to 6 pm IST. Check-ins from 9:01 am count as late. Unclosed days are incomplete and excluded from worked hours.
- All 330 API and 50 web tests passed, along with type checks, builds and API smoke. Local Chrome checks covered a complete shift, employee filtering and CSV download against a temporary database. Production verification remains pending.

- Sales analytics in `5c59141` adds `/dashboard/analytics` for admins and managers. Conversion measures the share of leads created during the selected IST period currently in the chosen stage. The leaderboard shows ten reps and CSV includes all filtered reps.
- All 324 API and 46 web tests passed, along with type checks, builds and API smoke. Local Chrome checks covered layouts and roles with simulated data. The local demo API returned four reps. Signed-in production verification remains pending.

- Careers in `3b91765` adds `/careers` and `/dashboard/recruitment`. Only admins of the configured hiring company manage openings and applications. See `docs/CAREERS.md` for private bucket and Render setup. No openings are seeded.
- All 319 API and 43 web tests passed with type checks, builds and API smoke. Local Chrome checks used simulated responses. Production résumé storage and application email delivery remain unverified.

- Contact Us in `8e50689` adds `/contact` and public `POST /api/v1/contact` with validation and rate limits. Render needs `CONTACT_TO`, `RESEND_API_KEY` and `INVITATION_FROM`. Resend sends the enquiry to the configured inbox before attempting a visitor receipt.
- All 309 API and 41 web tests passed, along with type checks, builds and API smoke. Tests used MongoDB 7.0.24. Production form delivery remains unverified.

- The public About Us page in `75354c3` is available at `/about` from the homepage header and footer. Its ten sections cover the product, leadership responsibilities, development milestones and future plans. The page links to the demo and company setup.
- All 39 web tests, web type check and production build passed. Local Chrome checks covered desktop and phone widths, section links and homepage navigation. Production verification is pending.

- Custom sales pipelines in `aa49450` add List and Board views under Leads. Column counts cover loaded leads. Drag a card or use its stage menu to move it. Moves use the existing lead update route and appear in the timeline.
- Admins can use Pipeline settings to add, rename, colour and reorder up to 50 stages. The first stage is the default for new leads. Existing stage IDs are preserved. The API rejects stale edits and omitted stages on `PUT /api/v1/lead-statuses`.
- All 301 API tests across 19 suites and 39 web tests passed, along with type checks, both builds and API smoke. Desktop and mobile Chrome checks used sample data. Signed-in production verification remains pending.

- Dashboard alerts in `e829e54` refresh every minute through `GET /api/v1/reports/alerts`. The bell counts overdue pending tasks and active reps with no logged outgoing call in the last two hours. Task and rep links open the filtered agenda or team report.
- Call checks run weekdays from 11 AM until 6 PM IST, assuming a 9 AM start. Delayed sync can affect results. Admins see company alerts, managers see their own and direct reports' overdue tasks plus team call alerts, and reps see only their overdue tasks. These alerts are in-app only.
- All 296 API tests across 19 suites and 36 web tests passed, along with type checks, both builds and API smoke. Desktop and mobile Chrome checks used sample data. Signed-in production verification remains pending.

- Team activity in `d6f65f6` supports inclusive IST date ranges, presets, team and rep filters, and totals across all pages. Admins can select a manager. Managers see only their direct reports. Inactive reps remain visible for historical reporting.
- The dashboard at `/dashboard/team` uses `GET /api/v1/reports/team-activity` and downloads all filtered rows from `GET /api/v1/reports/export`. The original single-date response remains compatible. CSV talk time is in seconds.
- All 291 API tests across 19 suites and 34 web tests passed, along with both API type checks, web type check, builds and API smoke. Chrome checks used simulated responses at desktop and mobile widths. Signed-in production verification remains pending.

- Round-robin assignment in `fc21e4f` is optional on new leads and CSV imports. Admins share a company rotation. Each manager rotates among active direct reps. Manual assignment remains the default. Invalid, duplicate and failed rows consume no turn.
- The lead timeline shows new assignments and transfers, hiding names outside the viewer's scope. Earlier records were not backfilled.
- All 287 API tests across 19 suites and 32 web tests passed, along with type checks, builds and API smoke. The owner selector passed local rendering checks for all three roles. Live browser verification is pending.

- Local `main` includes the dependency fixes in `6531dda`, based on `9352e97`.
- API: auth, users, leads, notes, tasks (with `leadId` filter), lead statuses, call sync, excluded numbers.
- Live API: https://mergedialix.onrender.com (Render).
- Web: login, token refresh, lead list and filters, create/edit, lead detail with notes, tasks and reassign.
- Admins can open Members at `/dashboard/members` to search and filter accounts, add or edit members, assign reps to managers, and deactivate accounts. The web release in `516c367` passed 22 tests, typecheck and production build.
- In `3772c62`, admins can send or resend an invitation email from Members for active accounts with an email and no password. They can also create a link to share privately. Account reactivation is unavailable in the dashboard.
- For email delivery, configure Render with `RESEND_API_KEY`, a verified sender email in `INVITATION_FROM` and `INVITATION_WEB_ORIGIN=https://mergedialix.vercel.app`. Disable link tracking for invitations. The API limits each admin to 30 email requests per 15 minutes. Queued means Resend accepted the request. If sending is unconfirmed, copy the same link instead of generating a replacement.
- The member opens `/invite` using the full link, enters the invited email, sets a first password and signs in. Links work once for 24 hours. Replacement, deactivation or a change to email, phone or role invalidates the old link.
- Password recovery in `ab8ec04` uses the existing Resend settings. From login, open `/forgot-password` and request a link. Only active accounts with an existing password receive email. The response is the same for every valid email. Each address is limited to three requests per 15 minutes.
- Open the full `/reset-password` link within 30 minutes. A replacement invalidates the previous link. A successful reset consumes the link and invalidates existing access and refresh tokens on all devices.
- In `8c0f2d4`, all five password fields on `/login`, `/invite` and `/reset-password` start hidden and have independent show and hide buttons. All 26 web tests, typecheck and production build passed. Local Chrome checks passed on each page at 390 and 1280 pixels.
- Company signup in `0c72662` starts at `/onboarding` and uses the existing Resend settings. New owners have 30 minutes to open the email link, review their details at `/onboarding/verify` and set a password. Existing accounts cannot register again with the same email.
- Completing verification creates an isolated free workspace, its first admin and six default lead stages in one transaction. The admin signs in automatically and lands on `/dashboard/welcome`. Employees joining an existing workspace still need an invitation.
- In `52e75cb`, the signup confirmation explains sign-in, password recovery and pending invitations without disclosing membership. Resends wait 60 seconds per address and respect the three-request limit in 15 minutes. The countdown tracks requests on the current page. The API enforces its own limit across clients.
- The registration release passed 30 web tests, web typecheck and production build. Chrome checks at 390 and 1280 pixels used simulated responses and time. That API run passed 281 tests across 19 suites, both typechecks, build and smoke test. The user confirmed invitation email receipt. Live registration and password reset email delivery remain unverified.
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

Verify registration email delivery, workspace creation and password recovery with an authorized test account after deployment.
