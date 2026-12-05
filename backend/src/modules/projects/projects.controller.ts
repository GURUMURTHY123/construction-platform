import type { ListProjectsQuery } from '@site/shared';
import type { Request, Response } from 'express';
import { requireUser } from '../../common/context';
import { toPageRequest } from '../../common/pagination';
import { validatedQuery } from '../../common/http/request';
import { toMilestoneDto, toPhaseDto, toProjectDto } from './projects.mapper';
import type { MilestoneCompletionService } from './milestone-completion.service';
import type { PlanService } from './plan.service';
import type { ProjectService } from './projects.service';

const SORTABLE_FIELDS = ['name', 'code', 'status', 'startDate', 'expectedEndDate', 'createdAt'];

export function createProjectController(
  projects: ProjectService,
  plan: PlanService,
  completion: MilestoneCompletionService,
) {
  return {
    async list(req: Request, res: Response) {
      const user = requireUser(req);
      const query = validatedQuery<ListProjectsQuery>(req);
      const page = await projects.list(
        user,
        query,
        toPageRequest(query, SORTABLE_FIELDS, 'createdAt:desc'),
      );
      res.json({ ...page, data: page.data.map((project) => toProjectDto(project, user)) });
    },

    async get(req: Request<{ id: string }>, res: Response) {
      const user = requireUser(req);
      res.json(toProjectDto(await projects.get(user, req.params.id), user));
    },

    async create(req: Request, res: Response) {
      const user = requireUser(req);
      res.status(201).json(toProjectDto(await projects.create(user, req.body), user));
    },

    async update(req: Request<{ id: string }>, res: Response) {
      const user = requireUser(req);
      res.json(toProjectDto(await projects.update(user, req.params.id, req.body), user));
    },

    async setTeam(req: Request<{ id: string }>, res: Response) {
      const user = requireUser(req);
      res.json(toProjectDto(await projects.setTeam(user, req.params.id, req.body), user));
    },

    async members(req: Request<{ id: string }>, res: Response) {
      res.json(await projects.members(requireUser(req), req.params.id));
    },

    // ---- phases

    async listPhases(req: Request<{ id: string }>, res: Response) {
      const phases = await plan.listPhases(requireUser(req), req.params.id);
      res.json(phases.map(toPhaseDto));
    },

    async createPhase(req: Request<{ id: string }>, res: Response) {
      const phase = await plan.createPhase(requireUser(req), req.params.id, req.body);
      res.status(201).json(toPhaseDto(phase));
    },

    async updatePhase(req: Request<{ id: string }>, res: Response) {
      res.json(toPhaseDto(await plan.updatePhase(requireUser(req), req.params.id, req.body)));
    },

    async deletePhase(req: Request<{ id: string }>, res: Response) {
      await plan.deletePhase(requireUser(req), req.params.id);
      res.status(204).end();
    },

    // ---- milestones

    async listMilestones(req: Request<{ id: string }>, res: Response) {
      const { status, phaseId } = req.query as { status?: string; phaseId?: string };
      const milestones = await plan.listMilestones(requireUser(req), req.params.id, {
        status,
        phaseId,
      });
      res.json(milestones.map(toMilestoneDto));
    },

    async createMilestone(req: Request<{ id: string }>, res: Response) {
      const milestone = await plan.createMilestone(requireUser(req), req.params.id, req.body);
      res.status(201).json(toMilestoneDto(milestone));
    },

    async updateMilestone(req: Request<{ id: string }>, res: Response) {
      res.json(
        toMilestoneDto(await plan.updateMilestone(requireUser(req), req.params.id, req.body)),
      );
    },

    async deleteMilestone(req: Request<{ id: string }>, res: Response) {
      await plan.deleteMilestone(requireUser(req), req.params.id);
      res.status(204).end();
    },

    async requestMilestoneCompletion(req: Request<{ id: string }>, res: Response) {
      const milestone = await completion.requestCompletion(requireUser(req), req.params.id);
      res.json(toMilestoneDto(milestone));
    },

    async withdrawMilestoneCompletion(req: Request<{ id: string }>, res: Response) {
      const milestone = await completion.withdrawCompletion(requireUser(req), req.params.id);
      res.json(toMilestoneDto(milestone));
    },
  };
}
