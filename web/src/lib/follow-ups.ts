const istOffset = 330 * 60_000;

export function istInput(instant: Date) {
  return new Date(instant.getTime() + istOffset).toISOString().slice(0, 16);
}

export function istDay(instant: Date) {
  return istInput(instant).slice(0, 10);
}

export function dueInstant(input: string) {
  return new Date(input + '+05:30').toISOString();
}

// Calendar keys represent civil dates. UTC arithmetic keeps the browser's zone out of the grid.
export function monthGrid(month: string, offset = 0) {
  const first = new Date(month + '-01T00:00:00Z');
  first.setUTCMonth(first.getUTCMonth() + offset);
  const last = new Date(first);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  const from = first.toISOString().slice(0, 10);
  const to = last.toISOString().slice(0, 10);
  const key = from.slice(0, 7);
  const days = Array.from({ length: last.getUTCDate() }, (_, i) =>
    key + '-' + String(i + 1).padStart(2, '0'));
  return {
    key, from, to, days, blanks: (first.getUTCDay() + 6) % 7,
    label: first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
  };
}

export function taskTiming(dueAt: string, now: Date) {
  const instant = new Date(dueAt);
  if (instant < now) return 'overdue';
  return istDay(instant) === istDay(now) ? 'today' : 'upcoming';
}
