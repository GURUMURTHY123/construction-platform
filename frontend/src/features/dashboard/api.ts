import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { DashboardDto, Page, ProjectDto } from '@site/shared';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';

/**
 * The dashboard numbers, optionally narrowed to one project. While a new filter loads, the
 * previous numbers stay on screen (dimmed by the page) instead of flashing back to skeletons.
 */
export function useDashboard(projectId: string, enabled: boolean) {
  return useQuery({
    queryKey: qk.dashboard.list({ projectId }),
    queryFn: ({ signal }) =>
      api.get<DashboardDto>('/dashboard', {
        // An empty string means "all projects"; the api client leaves it out of the URL.
        query: { projectId },
        signal,
      }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** Projects for the filter dropdown. 100 is the API's page cap, plenty for a dropdown. */
export function useProjectOptions(enabled: boolean) {
  return useQuery({
    queryKey: qk.projects.list({ scope: 'dashboard-filter', limit: 100 }),
    queryFn: ({ signal }) =>
      api.get<Page<ProjectDto>>('/projects', { query: { limit: 100 }, signal }),
    enabled,
  });
}
