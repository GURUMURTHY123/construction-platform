/**
 * Public surface of the projects feature, for other features to reuse:
 *
 *   useProject(projectId: string)
 *     -> UseQueryResult<ProjectDto>        GET /projects/:id, cached under qk.projects.detail(id)
 *
 *   useProjectMembers(projectId: string)
 *     -> UseQueryResult<ProjectMemberDto[]> GET /projects/:id/members (names and project roles)
 *
 * Both are disabled while `projectId` is an empty string. Their cache keys sit under
 * qk.projects.detail(projectId), so invalidating that key refreshes the project and its members.
 */
export { useProject, useProjectMembers } from './queries';
export { projectKeys } from './keys';
