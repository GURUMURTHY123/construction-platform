import type { Page, PaginationQuery } from '@site/contracts';
import { badRequest } from './errors';

export type { Page };

export interface PageRequest {
  page: number;
  limit: number;
  sort: Record<string, 1 | -1>;
}

export function toPage<T>(data: T[], total: number, req: PageRequest): Page<T> {
  return {
    data,
    page: req.page,
    limit: req.limit,
    total,
    totalPages: Math.ceil(total / req.limit),
  };
}

/**
 * Turn a validated list query into a page request. Sorting is allow-listed per resource so a client
 * cannot force a sort that has no index.
 */
export function toPageRequest(
  query: PaginationQuery,
  allowedSortFields: readonly string[],
  defaultSort: string,
): PageRequest {
  const [field, direction] = (query.sort ?? defaultSort).split(':') as [string, 'asc' | 'desc'];
  if (!allowedSortFields.includes(field)) {
    throw badRequest('INVALID_SORT', `Cannot sort by "${field}"`, { allowed: allowedSortFields });
  }
  return { page: query.page, limit: query.limit, sort: { [field]: direction === 'asc' ? 1 : -1 } };
}
