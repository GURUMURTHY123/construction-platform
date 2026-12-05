import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type {
  MilestoneDto,
  Page,
  PhaseDto,
  ProjectDto,
  ProjectMemberDto,
  ProjectStatus,
  UserDto,
} from '@site/shared';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { projectKeys } from './keys';

// A type alias (not an interface) so it is assignable to the API client's query-params record.
export type ProjectListFilters = {
  page: number;
  limit: number;
  q: string;
  status: ProjectStatus | '';
  city: string;
  sort: string;
};

/** One page of projects. The previous page stays on screen while the next one loads. */
export function useProjectList(filters: ProjectListFilters) {
  return useQuery({
    queryKey: qk.projects.list({ ...filters }),
    queryFn: ({ signal }) => api.get<Page<ProjectDto>>('/projects', { query: filters, signal }),
    placeholderData: keepPreviousData,
  });
}

/** One project. Also exported from the feature index for other screens. */
export function useProject(projectId: string) {
  return useQuery({
    queryKey: qk.projects.detail(projectId),
    queryFn: ({ signal }) => api.get<ProjectDto>(`/projects/${projectId}`, { signal }),
    enabled: Boolean(projectId),
  });
}

/** The people on a project, with their names. Also exported from the feature index. */
export function useProjectMembers(projectId: string) {
  return useQuery({
    queryKey: projectKeys.members(projectId),
    queryFn: ({ signal }) =>
      api.get<ProjectMemberDto[]>(`/projects/${projectId}/members`, { signal }),
    enabled: Boolean(projectId),
  });
}

export function usePhases(projectId: string) {
  return useQuery({
    queryKey: projectKeys.phases(projectId),
    queryFn: ({ signal }) => api.get<PhaseDto[]>(`/projects/${projectId}/phases`, { signal }),
    enabled: Boolean(projectId),
  });
}

export function useMilestones(projectId: string) {
  return useQuery({
    queryKey: projectKeys.milestones(projectId),
    queryFn: ({ signal }) =>
      api.get<MilestoneDto[]>(`/projects/${projectId}/milestones`, { signal }),
    enabled: Boolean(projectId),
  });
}

const USER_PICKER_FILTERS = { limit: 100, isActive: 'true' };

/**
 * People who can be put on a project team: active, internal users. The server rejects contractor
 * accounts, so they are filtered out here rather than offered and then refused.
 */
export function useAssignableUsers(enabled: boolean) {
  return useQuery({
    queryKey: qk.users.list(USER_PICKER_FILTERS),
    queryFn: ({ signal }) =>
      api.get<Page<UserDto>>('/users', { query: USER_PICKER_FILTERS, signal }),
    enabled,
    select: (page) =>
      page.data.filter(
        (user) => user.isActive && user.roleKey !== 'CONTRACTOR' && !user.contractorId,
      ),
  });
}
