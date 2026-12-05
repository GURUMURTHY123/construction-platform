import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

type Patch = Record<string, string | null | undefined>;

interface SetOptions {
  /** Add a history entry (tabs, paging) instead of replacing the current one (filters, typing). */
  push?: boolean;
}

/**
 * List state lives in the query string so a filtered view can be bookmarked, shared and survives
 * a refresh. Changing anything except `page` sends you back to page 1, because page 3 of a new
 * filter may not exist.
 */
export function useUrlParams() {
  const [params, setParams] = useSearchParams();

  const get = useCallback((key: string) => params.get(key) ?? '', [params]);

  const set = useCallback(
    (patch: Patch, { push = false }: SetOptions = {}) => {
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          for (const [key, value] of Object.entries(patch)) {
            if (value === null || value === undefined || value === '') next.delete(key);
            else next.set(key, value);
          }
          if (!('page' in patch)) next.delete('page');
          return next;
        },
        { replace: !push },
      );
    },
    [setParams],
  );

  /** Replaces the whole query string (used when switching tabs, so filters do not carry over). */
  const reset = useCallback(
    (next: Patch = {}) => {
      const fresh = new URLSearchParams();
      for (const [key, value] of Object.entries(next)) if (value) fresh.set(key, value);
      setParams(fresh);
    },
    [setParams],
  );

  /** The `page` param as a positive integer; anything else means page 1. */
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '', 10) || 1);

  return { params, get, set, reset, page };
}
