import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { AuditLogDto, Page } from '@site/shared';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { projectLookupQuery } from '@/lib/project-lookups';

export interface AuditQueryParams {
  page?: number;
  limit?: number;
  resourceType?: string;
  action?: string;
  actorId?: string;
  projectId?: string;
  /** ISO timestamps; the API filters on createdAt. */
  from?: string;
  to?: string;
}

export function useAuditLogs(params: AuditQueryParams) {
  return useQuery({
    queryKey: qk.audit.list({ ...params }),
    queryFn: ({ signal }) =>
      api.get<Page<AuditLogDto>>('/audit-logs', { query: { ...params }, signal }),
    placeholderData: keepPreviousData,
  });
}

/** Projects for the filter dropdown. Needs `projects` access, so callers pass `enabled`. */
export function useProjectOptions(enabled: boolean) {
  return useQuery({
    ...projectLookupQuery(),
    enabled,
  });
}
