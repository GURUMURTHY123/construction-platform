import type { ListProjectsQuery } from '@site/shared';
import type { Request, Response } from 'express';
import { requireUser } from '../../common/context';
import { toPageRequest } from '../../common/pagination';
import { toMilestoneDto, toPhaseDto, toProjectDto } from './projects.mapper';
import type { PlanService } from './plan.service';
import type { ProjectService } from './projects.service';

const SORTABLE = ['name', 'code', 'status', 'startDate', 'expectedEndDate', 'createdAt'];

export class ProjectController {
  constructor(
    private readonly projects: ProjectService,
    private readonly plan: PlanService,
  ) {}

  list = async (req: Request, res: Response) => {
    const user = requireUser(req);
    const query = req.query as unknown as ListProjectsQuery;
    const page = await this.projects.list(
      user,
      query,
      toPageRequest(query, SORTABLE, 'createdAt:desc'),
    );
    res.json({ ...page, data: page.data.map((p) => toProjectDto(p, user)) });
  };

  get = async (req: Request, res: Response) => {
    const user = requireUser(req);
    res.json(toProjectDto(await this.projects.get(user, req.params.id!), user));
  };

  create = async (req: Request, res: Response) => {
    const user = requireUser(req);
    res.status(201).json(toProjectDto(await this.projects.create(user, req.body), user));
  };

  update = async (req: Request, res: Response) => {
    const user = requireUser(req);
    res.json(toProjectDto(await this.projects.update(user, req.params.id!, req.body), user));
  };

  setTeam = async (req: Request, res: Response) => {
    const user = requireUser(req);
    res.json(toProjectDto(await this.projects.setTeam(user, req.params.id!, req.body), user));
  };

  members = async (req: Request, res: Response) => {
    res.json(await this.projects.members(requireUser(req), req.params.id!));
  };

  // phases
  listPhases = async (req: Request, res: Response) => {
    res.json((await this.plan.listPhases(requireUser(req), req.params.id!)).map(toPhaseDto));
  };
  createPhase = async (req: Request, res: Response) => {
    res
      .status(201)
      .json(toPhaseDto(await this.plan.createPhase(requireUser(req), req.params.id!, req.body)));
  };
  updatePhase = async (req: Request, res: Response) => {
    res.json(toPhaseDto(await this.plan.updatePhase(requireUser(req), req.params.id!, req.body)));
  };
  deletePhase = async (req: Request, res: Response) => {
    await this.plan.deletePhase(requireUser(req), req.params.id!);
    res.status(204).end();
  };

  // milestones
  listMilestones = async (req: Request, res: Response) => {
    const { status, phaseId } = req.query as { status?: string; phaseId?: string };
    res.json(
      (await this.plan.listMilestones(requireUser(req), req.params.id!, { status, phaseId })).map(
        toMilestoneDto,
      ),
    );
  };
  createMilestone = async (req: Request, res: Response) => {
    res
      .status(201)
      .json(
        toMilestoneDto(await this.plan.createMilestone(requireUser(req), req.params.id!, req.body)),
      );
  };
  updateMilestone = async (req: Request, res: Response) => {
    res.json(
      toMilestoneDto(await this.plan.updateMilestone(requireUser(req), req.params.id!, req.body)),
    );
  };
  deleteMilestone = async (req: Request, res: Response) => {
    await this.plan.deleteMilestone(requireUser(req), req.params.id!);
    res.status(204).end();
  };
}
