import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { ProjectDto } from '@site/shared';
import { qk } from '@/lib/query-keys';
import { projectKeys } from './keys';

/**
 * Cache updates shared by the project mutations. Writing the server's response straight into the
 * cache means the new `version` is available immediately, so a second edit cannot send a stale one.
 */
export function useProjectCache(projectId: string) {
  const queryClient = useQueryClient();

  /** Replace the cached project (a mutation response or a 409's `details.current`). */
  const setProject = useCallback(
    (project: ProjectDto) => queryClient.setQueryData(qk.projects.detail(projectId), project),
    [queryClient, projectId],
  );

  /** The project's own list rows (lists show status and team count) need a refetch too. */
  const invalidateLists = useCallback(
    () => queryClient.invalidateQueries({ queryKey: qk.projects.list() }),
    [queryClient],
  );

  /** Phases and milestones after any plan change; milestone counts also feed the overview. */
  const invalidatePlan = useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: projectKeys.phases(projectId) }),
        queryClient.invalidateQueries({ queryKey: projectKeys.milestones(projectId) }),
      ]),
    [queryClient, projectId],
  );

  const invalidateMembers = useCallback(
    () => queryClient.invalidateQueries({ queryKey: projectKeys.members(projectId) }),
    [queryClient, projectId],
  );

  return { setProject, invalidateLists, invalidatePlan, invalidateMembers };
}
