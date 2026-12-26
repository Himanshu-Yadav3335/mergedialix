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
