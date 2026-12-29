import type { AnalyticsQuery, SalesMetrics } from '@mergedialix/shared';
import { talkTime } from './reports';

export type SalesFilters = Omit<AnalyticsQuery, 'format'>;

export function analyticsPath(filters: SalesFilters, csv = false) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
  if (csv) query.set('format', 'csv');
  return '/reports/analytics?' + query;
}

export function percent(part: number, total: number) {
  return total ? (100 * part / total).toFixed(1) + '%' : '—';
}

export function average(row: Pick<SalesMetrics, 'talkSeconds' | 'connected'>) {
  return row.connected ? talkTime(Math.round(row.talkSeconds / row.connected)) : '—';
}

export function validRange({ from, to }: Pick<SalesFilters, 'from' | 'to'>) {
  const span = Date.parse(to) - Date.parse(from);
  return span >= 0 && span < 366 * 86400000;
}
