import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  DOCUMENT_CATEGORIES,
  DOCUMENT_VISIBILITIES,
  type DocumentCategory,
  type DocumentVisibility,
} from '@site/shared';
import { SORT_FIELDS } from './labels';

export const PAGE_SIZE = 10;

export type SortField = (typeof SORT_FIELDS)[number]['value'];
export type SortDirection = 'asc' | 'desc';

const DEFAULT_SORT: { field: SortField; direction: SortDirection } = {
  field: 'createdAt',
  direction: 'desc',
};

export interface DocumentListParams {
  page: number;
  q: string;
  projectId: string;
  category: DocumentCategory | '';
  visibility: DocumentVisibility | '';
  sortField: SortField;
  sortDirection: SortDirection;
}

function parse(searchParams: URLSearchParams): DocumentListParams {
  const page = Number.parseInt(searchParams.get('page') ?? '', 10);
  const category = searchParams.get('category') ?? '';
  const visibility = searchParams.get('visibility') ?? '';
  const [field, direction] = (searchParams.get('sort') ?? '').split(':');
  return {
    page: Number.isInteger(page) && page > 0 ? page : 1,
    q: searchParams.get('q') ?? '',
    projectId: searchParams.get('projectId') ?? '',
    category: DOCUMENT_CATEGORIES.find((item) => item === category) ?? '',
    visibility: DOCUMENT_VISIBILITIES.find((item) => item === visibility) ?? '',
    sortField: SORT_FIELDS.find((item) => item.value === field)?.value ?? DEFAULT_SORT.field,
    sortDirection: direction === 'asc' || direction === 'desc' ? direction : DEFAULT_SORT.direction,
  };
}

/** The server's `field:direction` form of the current sort. */
export function sortParam(params: Pick<DocumentListParams, 'sortField' | 'sortDirection'>): string {
  return `${params.sortField}:${params.sortDirection}`;
}

/**
 * The page, filters and sort live in the URL, so a refresh, a shared link and the back button all
 * restore the same view. Values equal to their defaults are left out of the URL.
 */
export function useDocumentListParams() {
  const [searchParams, setSearchParams] = useSearchParams();
  const params = useMemo(() => parse(searchParams), [searchParams]);

  const update = useCallback(
    (patch: Partial<DocumentListParams>, options: { replace?: boolean } = {}) => {
      setSearchParams(
        (previous) => {
          const merged = { ...parse(previous), ...patch };
          // Any change other than paging itself sends the user back to the first page.
          if (!('page' in patch)) merged.page = 1;

          const next = new URLSearchParams(previous);
          const set = (key: string, value: string, isDefault = false) => {
            if (isDefault || value === '') next.delete(key);
            else next.set(key, value);
          };
          set('page', String(merged.page), merged.page === 1);
          set('q', merged.q);
          set('projectId', merged.projectId);
          set('category', merged.category);
          set('visibility', merged.visibility);
          set(
            'sort',
            sortParam(merged),
            merged.sortField === DEFAULT_SORT.field &&
              merged.sortDirection === DEFAULT_SORT.direction,
          );
          return next;
        },
        { replace: options.replace },
      );
    },
    [setSearchParams],
  );

  return { params, update };
}
