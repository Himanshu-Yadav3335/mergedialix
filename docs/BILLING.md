# Billing pilot

Admin users can compare plans at /dashboard/billing. Existing workspaces keep their current permissions and quote flow. Billing is a single-workspace sandbox. Never select an existing customer workspace for this pilot.

## Set up a dedicated test workspace

1. Create four INR plans in Razorpay test mode with interval 1. Set their IDs on the API server using the names below. Amounts in the table are paise per seat.
2. Configure RAZORPAY_KEY_ID (must start with rzp_test_), RAZORPAY_KEY_SECRET and a separate RAZORPAY_WEBHOOK_SECRET in the API host's secret settings. Keep them off the frontend and out of logs.
3. Configure Razorpay subscription events for the test API at /api/v1/billing/webhook over HTTPS. Use the same webhook secret. Include activation, charges, payment failures with subscription status changes, updates, pause, resume, cancellation and completion. Only events containing a subscription entity are supported.
4. Set BILLING_TEST_COMPANY_ID to the dedicated company's MongoDB ID and restart the API. This setting immediately restricts attendance, team activity, sales analytics, report exports and alerts for this company until paid Growth access is confirmed. Missing credentials block checkout. Remove the company setting to revert to ordinary pilot access.

| Variable | Period | Paise |
| --- | --- | ---: |
| RAZORPAY_STARTER_MONTHLY | monthly | 29900 |
| RAZORPAY_STARTER_ANNUAL | yearly | 299000 |
| RAZORPAY_GROWTH_MONTHLY | monthly | 49900 |
| RAZORPAY_GROWTH_ANNUAL | yearly | 499000 |

## Acceptance checks

1. Sign in as a sandbox admin. Choose at least the active member count. Confirm the price, create a [test subscription](https://razorpay.com/docs/api/payments/subscriptions/create-subscription/) and open the hosted link. The authorization window is one day. The subscription runs for up to 60 monthly or five yearly charges.
2. Complete a simulated payment. Verify the [signed webhook](https://razorpay.com/docs/webhooks/validate-test/) triggers a provider refresh. Refresh status manually if needed. Check paid Growth unlocks reporting and Starter does not. The permanent company plan stays unchanged.
3. Compare recent [provider invoices](https://razorpay.com/docs/api/payments/subscriptions/fetch-invoices/) with Razorpay. The dashboard shows up to ten for the current subscription. Check a [plan change](https://razorpay.com/docs/api/payments/subscriptions/update-subscription/) at cycle end using a supported payment method. Test [cancellation](https://razorpay.com/docs/api/payments/subscriptions/cancel-subscription/) separately.
4. Confirm the admin sees an in-app notice in the final seven days of a cycle and after expiry. No reminder email job is installed. Seat minimums apply at checkout and plan change only. Test invite limits, renewal failures, notification delivery and tax invoice requirements before any live rollout.

## Recovery

A timeout during creation or a server crash may leave billing locked. Stop retrying. Check the company's billingLock against the request note in the Razorpay test dashboard. Confirm no request is in flight and resolve any unlinked mandate with the provider before an authorized operator clears that exact lock for that company. Then refresh status. Do not rotate plan IDs or switch provider accounts while a test subscription is active.
