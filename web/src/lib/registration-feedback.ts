const minute = 60_000;
const windowMs = 15 * minute;

export type RequestHistory = ReadonlyMap<string, number[]>;

function key(email: string) {
  return email.trim().toLowerCase();
}

// Keep only this page's requests. The server enforces the limit across clients.
export function recordRequest(history: RequestHistory, email: string, now: number): RequestHistory {
  const updated = new Map(history);
  const recent = (history.get(key(email)) ?? []).filter(time => now - time < windowMs);
  updated.set(key(email), [...recent, now]);
  return updated;
}

export function secondsUntilResend(history: RequestHistory, email: string, now: number) {
  const times = history.get(key(email)) ?? [];
  const latest = times.at(-1);
  if (latest === undefined) return 0;
  const third = times.at(-3);
  const next = Math.max(latest + minute, third === undefined ? 0 : third + windowMs);
  return Math.max(0, Math.ceil((next - now) / 1000));
}

export function countdown(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
