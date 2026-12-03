'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Page } from '../api/p1-client';

export function useCursorPage<T extends { id: string }>(
  request: (
    cursor: string | undefined,
    signal: AbortSignal,
  ) => Promise<Page<T>>,
) {
  const [items, setItems] = useState<T[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ cause: unknown; cursor?: string }>();
  const current = useRef<AbortController | undefined>(undefined);

  const load = useCallback(
    async (cursor?: string) => {
      if (current.current) return;
      const controller = new AbortController();
      current.current = controller;
      setLoading(true);
      setError(undefined);
      try {
        const page = await request(cursor, controller.signal);
        if (controller.signal.aborted) return;
        setItems((previous) => {
          const merged = new Map(previous.map((item) => [item.id, item]));
          for (const item of page.items) {
            if (!merged.has(item.id)) merged.set(item.id, item);
          }
          return [...merged.values()];
        });
        setNextCursor(page.nextCursor === cursor ? null : page.nextCursor);
      } catch (cause) {
        if (!controller.signal.aborted) setError({ cause, cursor });
      } finally {
        if (current.current === controller) {
          current.current = undefined;
          setLoading(false);
        }
      }
    },
    [request],
  );

  useEffect(() => {
    void load();
    return () => {
      current.current?.abort();
      current.current = undefined;
    };
  }, [load]);

  return { items, setItems, nextCursor, loading, error, load };
}
