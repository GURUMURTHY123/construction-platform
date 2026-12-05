import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { AuditLogDto, Page, ProjectDto } from '@site/shared';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';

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
    // The extra `purpose` keeps this entry apart from any full project list in the cache.
    queryKey: qk.projects.list({ limit: 100, purpose: 'audit-filter' }),
    queryFn: ({ signal }) =>
      api.get<Page<ProjectDto>>('/projects', { query: { limit: 100 }, signal }),
    enabled,
    staleTime: 60_000,
  });
}
