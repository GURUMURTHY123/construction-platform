import { levelAtLeast } from '@site/contracts';
import type { MilestoneDto, PhaseDto, ProjectDto } from '@site/contracts';
import type { AuthUser } from '../../core/context';
import type { Milestone, Phase, Project } from './projects.repository';

/** Budget is shown only to callers whose role may see budgets. */
export function toProjectDto(p: Project, viewer: AuthUser): ProjectDto {
  const dto: ProjectDto = {
    id: p.id,
    code: p.code,
    name: p.name,
    description: p.description,
    location: p.location,
    startDate: p.startDate.toISOString(),
    expectedEndDate: p.expectedEndDate.toISOString(),
    status: p.status,
    team: p.team,
    version: p.version,
    createdAt: p.createdAt.toISOString(),
  };
  if (levelAtLeast(viewer.permissions.budget, 'VIEW')) dto.budget = p.budget;
  return dto;
}

export const toPhaseDto = (p: Phase): PhaseDto => ({
  id: p.id,
  projectId: p.projectId,
  name: p.name,
  order: p.order,
  startDate: p.startDate.toISOString(),
  endDate: p.endDate.toISOString(),
});

export const toMilestoneDto = (m: Milestone): MilestoneDto => ({
  id: m.id,
  projectId: m.projectId,
  phaseId: m.phaseId,
  name: m.name,
  dueDate: m.dueDate.toISOString(),
  status: m.status,
  completedAt: m.completedAt ? m.completedAt.toISOString() : null,
});
