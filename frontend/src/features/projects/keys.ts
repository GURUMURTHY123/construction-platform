import { qk } from '@/lib/query-keys';

/**
 * Sub-resources hang off the project's detail key, so `invalidateQueries({ queryKey:
 * qk.projects.detail(id) })` refreshes the project and everything below it, while each of these
 * can also be invalidated on its own.
 */
export const projectKeys = {
  members: (projectId: string) => [...qk.projects.detail(projectId), 'members'] as const,
  phases: (projectId: string) => [...qk.projects.detail(projectId), 'phases'] as const,
  milestones: (projectId: string) => [...qk.projects.detail(projectId), 'milestones'] as const,
};
