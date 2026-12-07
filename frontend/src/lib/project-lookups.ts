import { useMemo } from 'react';
import { queryOptions, useQuery } from '@tanstack/react-query';
import type { Page, ProjectDto } from '@site/shared';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';

/**
 * The one request every screen uses for "which projects can I pick or show a name for". Sharing the
 * key means the list is fetched once and reused by every feature. 100 is the API's page maximum.
 */
export function projectLookupQuery() {
  return queryOptions({
    queryKey: qk.projects.list({ purpose: 'lookup', limit: 100 }),
    queryFn: ({ signal }) =>
      api.get<Page<ProjectDto>>('/projects', { query: { limit: 100 }, signal }),
    staleTime: 60_000,
  });
}

export interface ProjectLookup {
  projects: ProjectDto[];
  byId: Map<string, ProjectDto>;
  isLoading: boolean;
  isPending: boolean;
  isError: boolean;
}

/** Projects as a list (for selects) and a map by id (for table cells). */
export function useProjectLookup(enabled = true): ProjectLookup {
  const query = useQuery({ ...projectLookupQuery(), enabled });
  // Memoised so components that use these in effects or memo dependencies do not re-run every render.
  const projects = useMemo(() => query.data?.data ?? [], [query.data]);
  const byId = useMemo(() => new Map(projects.map((project) => [project.id, project])), [projects]);
  return {
    projects,
    byId,
    isLoading: query.isLoading,
    isPending: query.isPending,
    isError: query.isError,
  };
}

export function projectLabel(project: ProjectDto | undefined): string {
  return project ? `${project.code} · ${project.name}` : 'Project';
}
