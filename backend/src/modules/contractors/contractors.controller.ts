import type { ListAssignmentsQuery, ListContractorsQuery, PaginationQuery } from '@site/shared';
import type { Request, Response } from 'express';
import { requireUser } from '../../common/context';
import { toPageRequest } from '../../common/pagination';
import { validatedQuery } from '../../common/http/request';
import type { AssignmentService } from './assignments.service';
import { toAssignmentDto, toContractorDto, toProgressDto } from './contractors.mapper';
import type { ContractorService } from './contractors.service';

export function createContractorController(
  contractors: ContractorService,
  assignments: AssignmentService,
) {
  return {
    async list(req: Request, res: Response) {
      const query = validatedQuery<ListContractorsQuery>(req);
      const page = await contractors.list(
        requireUser(req),
        query,
        toPageRequest(query, ['name', 'company', 'createdAt'], 'name:asc'),
      );
      res.json({ ...page, data: page.data.map(toContractorDto) });
    },

    async get(req: Request<{ id: string }>, res: Response) {
      res.json(toContractorDto(await contractors.get(requireUser(req), req.params.id)));
    },

    async create(req: Request, res: Response) {
      const { contractor, setupToken } = await contractors.create(requireUser(req), req.body);
      res.status(201).json({ ...toContractorDto(contractor), setupToken });
    },

    async giveLogin(req: Request<{ id: string }>, res: Response) {
      const { contractor, setupToken } = await contractors.giveLogin(
        requireUser(req),
        req.params.id,
        req.body.password,
      );
      res.status(201).json({ ...toContractorDto(contractor), setupToken });
    },

    async update(req: Request<{ id: string }>, res: Response) {
      res.json(
        toContractorDto(await contractors.update(requireUser(req), req.params.id, req.body)),
      );
    },

    // ---- assignments

    async listAssignments(req: Request, res: Response) {
      const query = validatedQuery<ListAssignmentsQuery>(req);
      const page = await assignments.list(
        requireUser(req),
        query,
        toPageRequest(query, ['createdAt'], 'createdAt:desc'),
      );
      res.json({ ...page, data: page.data.map(toAssignmentDto) });
    },

    async listForContractor(req: Request<{ id: string }>, res: Response) {
      const query = { ...validatedQuery<ListAssignmentsQuery>(req), contractorId: req.params.id };
      const page = await assignments.list(
        requireUser(req),
        query,
        toPageRequest(query, ['createdAt'], 'createdAt:desc'),
      );
      res.json({ ...page, data: page.data.map(toAssignmentDto) });
    },

    async createAssignment(req: Request<{ id: string }>, res: Response) {
      const assignment = await assignments.create(requireUser(req), req.params.id, req.body);
      res.status(201).json(toAssignmentDto(assignment));
    },

    async getAssignment(req: Request<{ id: string }>, res: Response) {
      res.json(toAssignmentDto(await assignments.get(requireUser(req), req.params.id)));
    },

    async updateAssignment(req: Request<{ id: string }>, res: Response) {
      res.json(
        toAssignmentDto(await assignments.update(requireUser(req), req.params.id, req.body)),
      );
    },

    // ---- progress

    async listProgress(req: Request<{ id: string }>, res: Response) {
      const query = validatedQuery<PaginationQuery>(req);
      const page = await assignments.listProgress(
        requireUser(req),
        req.params.id,
        toPageRequest(query, ['createdAt'], 'createdAt:desc'),
      );
      res.json({ ...page, data: page.data.map(toProgressDto) });
    },

    async submitProgress(req: Request<{ id: string }>, res: Response) {
      const submission = await assignments.submitProgress(
        requireUser(req),
        req.params.id,
        req.body,
      );
      res.status(201).json(toProgressDto(submission));
    },
  };
}
