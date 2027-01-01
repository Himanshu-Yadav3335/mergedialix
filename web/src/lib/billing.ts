import type { BillingSetup } from '@mergedialix/shared';

export const seatLabel = (count: number) => count + (count === 1 ? ' seat' : ' seats');

export const workspaceMessage = {
  unconfigured: 'BILLING_TEST_COMPANY_ID is missing from the API environment.',
  invalid: 'BILLING_TEST_COMPANY_ID must contain exactly 24 lowercase hexadecimal characters. Remove quotes, spaces and ObjectId().',
  different: 'This workspace does not match BILLING_TEST_COMPANY_ID. Sign in to the designated test workspace or check the ID in Render.',
  matched: 'This workspace matches BILLING_TEST_COMPANY_ID.',
} satisfies Record<BillingSetup['workspace'], string>;

export const fix = {
  missing: 'Add the missing value.',
  key: 'Use the complete Test Mode key ID starting with rzp_test_. Remove quotes and spaces.',
  secret: 'Check for extra spaces or surrounding quotes. Copy the original secret exactly.',
  reused: 'Use a separate webhook secret and enter the same value in Razorpay’s webhook settings.',
  plan: 'Copy the plan_ ID from Razorpay Test Mode → Subscriptions → Plans. A checkout URL won’t work.',
  duplicate: 'This ID is used more than once. Give each plan and billing cycle its own plan ID.',
} satisfies Record<BillingSetup['issues'][number]['reason'], string>;
