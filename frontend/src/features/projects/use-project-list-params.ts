import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PROJECT_STATUSES, type ProjectStatus } from '@site/shared';
import { readPage } from '@/lib/url-state';

export const PAGE_SIZE = 10;

export const SORT_FIELDS = [
  { value: 'createdAt', label: 'Date created' },
  { value: 'name', label: 'Name' },
  { value: 'code', label: 'Code' },
  { value: 'status', label: 'Status' },
  { value: 'startDate', label: 'Start date' },
  { value: 'expectedEndDate', label: 'End date' },
] as const;
export type SortField = (typeof SORT_FIELDS)[number]['value'];
export type SortDirection = 'asc' | 'desc';

/**
 * The "Sort by" choices: each is a field plus a direction, so the filter bar needs no separate
 * direction button and every control in it is the same kind of field.
 */
export const SORT_OPTIONS: ReadonlyArray<{
  field: SortField;
  direction: SortDirection;
  label: string;
}> = [
  { field: 'createdAt', direction: 'desc', label: 'Newest first' },
  { field: 'createdAt', direction: 'asc', label: 'Oldest first' },
  { field: 'name', direction: 'asc', label: 'Name, A to Z' },
  { field: 'name', direction: 'desc', label: 'Name, Z to A' },
  { field: 'code', direction: 'asc', label: 'Code, ascending' },
  { field: 'code', direction: 'desc', label: 'Code, descending' },
  { field: 'status', direction: 'asc', label: 'Status, A to Z' },
  { field: 'status', direction: 'desc', label: 'Status, Z to A' },
  { field: 'startDate', direction: 'asc', label: 'Start date, earliest first' },
  { field: 'startDate', direction: 'desc', label: 'Start date, latest first' },
  { field: 'expectedEndDate', direction: 'asc', label: 'End date, earliest first' },
  { field: 'expectedEndDate', direction: 'desc', label: 'End date, latest first' },
];

const DEFAULT_SORT: { field: SortField; direction: SortDirection } = {
  field: 'createdAt',
  direction: 'desc',
};

export interface ProjectListParams {
  page: number;
  q: string;
  status: ProjectStatus | '';
  city: string;
  sortField: SortField;
  sortDirection: SortDirection;
}

function parse(searchParams: URLSearchParams): ProjectListParams {
  const status = searchParams.get('status') ?? '';
  const [field, direction] = (searchParams.get('sort') ?? '').split(':');
  const sortField = SORT_FIELDS.find((item) => item.value === field)?.value;
  return {
    page: readPage(searchParams),
    q: searchParams.get('q') ?? '',
    status: PROJECT_STATUSES.find((item) => item === status) ?? '',
    city: searchParams.get('city') ?? '',
    sortField: sortField ?? DEFAULT_SORT.field,
    sortDirection: direction === 'asc' || direction === 'desc' ? direction : DEFAULT_SORT.direction,
  };
}

/** The server's `field:direction` form of the current sort. */
export function sortParam(params: Pick<ProjectListParams, 'sortField' | 'sortDirection'>): string {
  return `${params.sortField}:${params.sortDirection}`;
}

/**
 * The list's page, filters and sort live in the URL, so a refresh, a shared link and the back
 * button all restore the same view. Values equal to their defaults are left out of the URL.
 */
export function useProjectListParams() {
  const [searchParams, setSearchParams] = useSearchParams();
  const params = useMemo(() => parse(searchParams), [searchParams]);

  const update = useCallback(
    (patch: Partial<ProjectListParams>, options: { replace?: boolean } = {}) => {
      setSearchParams(
        (previous) => {
          const merged = { ...parse(previous), ...patch };
          // Any change other than paging itself sends the user back to the first page.
          if (!('page' in patch)) merged.page = 1;

          const next = new URLSearchParams(previous);
          const set = (key: string, value: string, isDefault: boolean) => {
            if (isDefault || value === '') next.delete(key);
            else next.set(key, value);
          };
          set('page', String(merged.page), merged.page === 1);
          set('q', merged.q, false);
          set('status', merged.status, false);
          set('city', merged.city, false);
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
