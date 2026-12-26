import type { WorkspaceAlerts } from '@mergedialix/shared';

export function alertCount(data: WorkspaceAlerts) {
  return data.overdueCount + data.inactiveCount;
}

export function alertTarget(id: string | null) {
  return id && /^[a-f\d]{24}$/i.test(id) ? id : '';
}

export function taskAlertLink(id: string) {
  return '/dashboard/follow-ups?due=overdue&taskId=' + encodeURIComponent(id);
}

export function repAlertLink(id: string) {
  return '/dashboard/team?repId=' + encodeURIComponent(id);
}

export const alertTime = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata',
});
