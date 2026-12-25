export const ROUND_ROBIN = 'round-robin';

export function assignmentInput(selection: string) {
  if (selection === ROUND_ROBIN) return { assignment: ROUND_ROBIN } as const;
  return selection ? { ownerId: selection } : {};
}
