import { z } from 'zod';

export const seatRates = { Starter: 299, Growth: 499 } as const;
export function seatPrice(plan: keyof typeof seatRates, cycle: 'monthly' | 'annual') {
  return seatRates[plan] * (cycle === 'annual' ? 10 : 1);
}
export const billingActionSchema = z.union([
  z.strictObject({ action: z.enum(['start', 'change']), plan: z.enum(['Starter', 'Growth']),
    cycle: z.enum(['monthly', 'annual']), seats: z.number().int().min(1).max(9999) }),
  z.strictObject({ action: z.enum(['cancel', 'refresh']) }),
]);
export type BillingAction = z.infer<typeof billingActionSchema>;
export type Subscription = {
  id: string;
  plan: keyof typeof seatRates;
  cycle: 'monthly' | 'annual';
  seats: number;
  status: string;
  paid: boolean;
  end: number | null;
  checkout: string | null;
  scheduled: boolean;
  stopping: boolean;
};
export const terminalStatuses = ['cancelled', 'completed', 'expired'];
export type BillingAccess = { growth: boolean; reminder: string | null };
export type BillingSetup = {
  workspace: 'unconfigured' | 'invalid' | 'different' | 'matched';
  issues: { field: string; reason: 'missing' | 'key' | 'secret' | 'reused' | 'plan' | 'duplicate' }[];
};
export type BillingSummary = BillingAccess & {
  setup: BillingSetup;
  plan: string; enabled: boolean; members: number; subscription: Subscription | null;
  invoices: { id: string; amount: number; status: string; url: string | null }[] | null;
};
