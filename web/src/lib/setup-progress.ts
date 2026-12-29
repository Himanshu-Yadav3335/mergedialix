import type { WorkspaceSetup } from '@mergedialix/shared';

export function setupProgress(status: WorkspaceSetup) {
  const steps = [
    { id: 'profile', title: 'Company profile', done: Boolean(status.companyName.trim()) },
    { id: 'team', title: 'Invite your team', done: status.hasTeammate },
    { id: 'lead', title: 'Add your first lead', done: status.hasLead },
    { id: 'sync', title: 'Sync a call from Android', done: status.hasSyncedCall },
    { id: 'task', title: 'Schedule a follow-up', done: status.hasFollowUp },
  ] as const;
  const completed = steps.filter(step => step.done).length;
  return { steps, completed, percent: Math.round(100 * completed / steps.length),
    next: steps.find(step => !step.done) };
}
