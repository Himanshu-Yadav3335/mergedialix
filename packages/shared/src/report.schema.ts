import type { StageColor } from './lead-status.schema';
import { z } from 'zod';

const memberId = z.string().regex(/^[a-f\d]{24}$/i);
const filters = {
  from: z.iso.date(),
  to: z.iso.date(),
  managerId: memberId.optional(),
  repId: memberId.optional(),
};

export const reportExportSchema = z.strictObject(filters)
  .refine(q => q.from <= q.to, 'Start date must be on or before end date.');
export type ReportFilters = z.infer<typeof reportExportSchema>;

export const analyticsSchema = z.strictObject({
  ...filters,
  stageId: memberId.optional(),
  interval: z.enum(['day', 'week', 'month']).default('day'),
  format: z.enum(['json', 'csv']).default('json'),
}).refine(q => q.from <= q.to && Date.parse(q.to) - Date.parse(q.from) < 366 * 86400000,
  'Select an ordered date range of up to 366 days.');
export type AnalyticsQuery = z.infer<typeof analyticsSchema>;
export interface SalesMetrics {
  leads: number;
  converted: number;
  outgoing: number;
  connected: number;
  missed: number;
  talkSeconds: number;
}
export interface SalesAnalytics {
  totals: SalesMetrics;
  stageId: string | null;
  stages: { id: string; name: string; count: number }[];
  trend: (SalesMetrics & { date: string })[];
  leaders: (SalesMetrics & { name: string; id: string })[];
  repCount: number;
}

export const teamActivityQuerySchema = z.strictObject({
  ...filters,
  from: filters.from.optional(),
  to: filters.to.optional(),
  date: z.iso.date().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: memberId.optional(),
}).refine(q => q.from === undefined && q.to === undefined ||
  (q.date === undefined && !!q.from && !!q.to && q.from <= q.to),
  'Use a single date or an ordered start and end date.');

export type TeamActivityQuery = z.infer<typeof teamActivityQuerySchema>;

export const alertsQuerySchema = z.strictObject({ afterRep: memberId.optional() });
export type AlertsQuery = z.infer<typeof alertsQuerySchema>;

export interface WorkspaceAlerts {
  asOf: string;
  overdueCount: number;
  overdue: { id: string; title: string; assignee: string; dueAt: string }[];
  inactiveCount: number;
  inactive: { id: string; name: string }[];
  since: string | null;
  nextRep: string | null;
}

export const dashboardQuerySchema = z.strictObject({});
export interface DashboardSummary {
  asOf: string;
  pipeline: { id: string; name: string; count: number; color?: StageColor }[];
  sources: { source: string | null; count: number }[];
  activity: { date: string; made: number; connected: number }[];
  overdue: number;
  remainingToday: number;
  nextTasks: { id: string; title: string; dueAt: string }[];
}
