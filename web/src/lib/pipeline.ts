import { STAGE_COLORS, type LeadStatusResponse, type SavePipelineInput, type StageColor } from '@mergedialix/shared';

const colors: Record<StageColor, string> = {
  blue: '#2458cf', amber: '#a35b05', orange: '#c2410c', violet: '#7340c3',
  green: '#12804b', red: '#be3040', teal: '#087d83', slate: '#52647c',
};

export function stageColor(index: number, color?: StageColor) {
  return color ?? STAGE_COLORS[index % STAGE_COLORS.length] ?? 'slate';
}

export function stageInk(index: number, color?: StageColor) {
  return colors[stageColor(index, color)];
}

export function stageDrafts(stages: LeadStatusResponse[]): SavePipelineInput['stages'] {
  return stages.map(({ id, updatedAt, name, color }, index) => ({
    id, updatedAt, name, color: stageColor(index, color),
  }));
}

export function reorder<T>(items: T[], index: number, shift: -1 | 1) {
  const target = index + shift;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) return items;
  const next = [...items];
  next.splice(target, 0, ...next.splice(index, 1));
  return next;
}

export function applyMove<T extends { id: string; statusId: string }>(
  items: T[], saved: T, statusFilter: string,
) {
  return items.map(item => item.id === saved.id ? saved : item)
    .filter(item => !statusFilter || item.statusId === statusFilter);
}
