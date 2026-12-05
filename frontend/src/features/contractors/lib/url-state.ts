import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useDebouncedValue } from './use-debounced-value';

/** Reads a positive page number from the query string; anything else means page 1. */
export function readPage(params: URLSearchParams, key = 'page'): number {
  const page = Number(params.get(key));
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

/**
 * List state (filters, sort, page, search) lives in the URL so a refresh, the back button and a
 * shared link all restore the same view. `update` changes some keys, drops empty ones, and goes back
 * to page 1 unless the caller sets the page itself (or passes `keepPage`, e.g. when only opening a
 * drawer), because a new filter makes the old page number meaningless.
 */
export function useUrlState() {
  const [params, setParams] = useSearchParams();

  const update = useCallback(
    (patch: Record<string, string | undefined>, options: { keepPage?: boolean } = {}) => {
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          for (const [key, value] of Object.entries(patch)) {
            if (value === undefined || value === '') next.delete(key);
            else next.set(key, value);
          }
          if (!('page' in patch) && !options.keepPage) next.delete('page');
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  return { params, update };
}

/**
 * Local text for a search box that is written to the URL ~300 ms after typing stops, so each
 * keystroke does not trigger a request.
 */
export function useSearchBox(committed: string, commit: (value: string) => void, delayMs = 300) {
  const [text, setText] = useState(committed);
  const debounced = useDebouncedValue(text, delayMs);

  useEffect(() => {
    if (debounced.trim() !== committed) commit(debounced.trim());
    // Only react to the debounced text; `committed` changing (back button) must not re-commit.
  }, [debounced]);

  return [text, setText] as const;
}
