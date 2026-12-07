import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * List screens keep their filters, sort and page in the query string, so a refresh, the back button
 * and a shared link all restore the same view. Everything here is the one shared way of doing that.
 */

/** "3" -> 3; anything else (missing, zero, negative, garbage) -> 1. */
export function parsePage(value: string | null | undefined): number {
  const page = Number.parseInt(value ?? '', 10);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

/** The page number stored under `key` in the query string. */
export function readPage(params: URLSearchParams, key = 'page'): number {
  return parsePage(params.get(key));
}

/** `null`, `undefined` and `''` all mean "remove this key". */
export type UrlPatch = Record<string, string | null | undefined>;

export interface UrlUpdateOptions {
  /** Keep the current page (for example when only opening a drawer). */
  keepPage?: boolean;
  /** Add a history entry (paging) instead of replacing the current one (filters, typing). */
  push?: boolean;
}

/**
 * Read and change the query string. Any change sends the list back to page 1 unless the patch sets
 * `page` itself or `keepPage` is passed, because page 3 of a narrower result may not exist.
 */
export function useUrlState() {
  const [params, setParams] = useSearchParams();

  const get = useCallback((key: string) => params.get(key) ?? '', [params]);

  const update = useCallback(
    (patch: UrlPatch, { keepPage = false, push = false }: UrlUpdateOptions = {}) => {
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          for (const [key, value] of Object.entries(patch)) {
            if (value === null || value === undefined || value === '') next.delete(key);
            else next.set(key, value);
          }
          if (!('page' in patch) && !keepPage) next.delete('page');
          return next;
        },
        { replace: !push },
      );
    },
    [setParams],
  );

  /** Replaces the whole query string (used when switching tabs, so filters do not carry over). */
  const reset = useCallback(
    (next: UrlPatch = {}) => {
      const fresh = new URLSearchParams();
      for (const [key, value] of Object.entries(next)) if (value) fresh.set(key, value);
      setParams(fresh);
    },
    [setParams],
  );

  return { params, get, update, reset, page: readPage(params) };
}

/**
 * A fixed set of list keys with one `update`, kept either in the URL (a page) or in component state
 * (a list embedded in a page that already owns the query string). Both have the same shape, so the
 * list component does not care where its state lives.
 */
export interface ListState {
  /** Current value for each key; an empty string means "not set". */
  values: Record<string, string>;
  /** Applies a change. An empty string removes the key; the page resets unless the patch sets it. */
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

/** List state in `?key=value` pairs. Other keys already in the URL are left alone. */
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

/** The same shape as `useUrlListState`, kept in component state. */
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
