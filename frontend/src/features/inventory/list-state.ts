import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * Where a list keeps its filters, sort and page. Pages keep them in the URL (so a filtered view can
 * be shared and survives a refresh); the list embedded in another page keeps them in memory, because
 * that page already owns the query string.
 */
export interface ListState {
  /** Current value for each key; an empty string means "not set". */
  values: Record<string, string>;
  /**
   * Applies a change. An empty string removes the key. The page resets to 1 on any change unless the
   * patch itself sets `page`, because the old page number rarely exists in a narrowed result set.
   */
  update: (patch: Record<string, string>) => void;
}

function applyPatch(current: Record<string, string>, patch: Record<string, string>) {
  const next = { ...current, ...patch };
  if (!('page' in patch)) delete next.page;
  for (const key of Object.keys(next)) {
    if (!next[key]) delete next[key];
  }
  return next;
}

/** Filters and page live in `?key=value` pairs. Other keys already in the URL are left alone. */
export function useUrlListState(keys: readonly string[]): ListState {
  const [params, setParams] = useSearchParams();
  const keyList = keys.join(',');

  const values = useMemo(
    () => Object.fromEntries(keyList.split(',').map((key) => [key, params.get(key) ?? ''])),
    [keyList, params],
  );

  const update = useCallback(
    (patch: Record<string, string>) => {
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          const current = Object.fromEntries(keyList.split(',').map((k) => [k, next.get(k) ?? '']));
          const merged = applyPatch(current, patch);
          for (const key of keyList.split(',')) {
            const value = merged[key];
            if (value) next.set(key, value);
            else next.delete(key);
          }
          return next;
        },
        // Filtering is refinement, not navigation: Back should leave the page, not undo each keystroke.
        { replace: true },
      );
    },
    [keyList, setParams],
  );

  return { values, update };
}

/** Same shape as the URL version, kept in component state. */
export function useLocalListState(keys: readonly string[]): ListState {
  const keyList = keys.join(',');
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(keys.map((key) => [key, ''])),
  );
  const update = useCallback(
    (patch: Record<string, string>) => {
      setValues((current) => {
        const merged = applyPatch(current, patch);
        return Object.fromEntries(keyList.split(',').map((key) => [key, merged[key] ?? '']));
      });
    },
    [keyList],
  );
  return { values, update };
}

/** "3" -> 3, anything else (missing, zero, garbage) -> 1. */
export function pageFrom(value: string | undefined): number {
  const page = Number.parseInt(value ?? '', 10);
  return Number.isFinite(page) && page >= 1 ? page : 1;
}
