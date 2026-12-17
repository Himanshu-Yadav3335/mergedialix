'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from './api';
import { errorText } from './leads';

/** Cursor-paginated list. `path` must already contain a "?". */
export function usePaged<T>(path: string) {
  const [items, setItems] = useState<T[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);

  const load = useCallback(
    async (after: string | null) => {
      setBusy(true);
      setError('');
      try {
        const url = after ? `${path}&cursor=${encodeURIComponent(after)}` : path;
        const res = await apiFetch<{ items: T[]; nextCursor: string | null }>(url);
        setItems((current) => (after ? [...current, ...res.items] : res.items));
        setCursor(res.nextCursor);
      } catch (err) {
        setError(errorText(err));
      }
      setBusy(false);
    },
    [path],
  );

  useEffect(() => {
    void load(null);
  }, [load]);

  return { items, cursor, error, busy, reload: () => load(null), more: () => load(cursor) };
}
