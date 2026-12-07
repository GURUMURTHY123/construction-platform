import type { ClockOutInput } from '@site/shared';
import type { Request, Response } from 'express';
import { requireUser } from '../../common/context';
import { toWorkSessionDto, type WorkSessionService } from './work-sessions.service';

export function createWorkSessionController(sessions: WorkSessionService) {
  return {
    async clockIn(req: Request<{ id: string }>, res: Response) {
      res
        .status(201)
        .json(toWorkSessionDto(await sessions.clockIn(requireUser(req), req.params.id)));
    },

    async clockOut(req: Request<{ id: string }>, res: Response) {
      const { note } = req.body as ClockOutInput;
      res.json(toWorkSessionDto(await sessions.clockOut(requireUser(req), req.params.id, note)));
    },

    async workLog(req: Request<{ id: string }>, res: Response) {
      res.json(await sessions.workLog(requireUser(req), req.params.id));
    },

    async forceClockOut(req: Request<{ id: string }>, res: Response) {
      const { note } = req.body as ClockOutInput;
      res.json(
        toWorkSessionDto(await sessions.forceClockOut(requireUser(req), req.params.id, note)),
      );
    },

    /** 200 with the running session, or 204 when the caller is not clocked in anywhere. */
    async mine(req: Request, res: Response) {
      const open = await sessions.myOpenSession(requireUser(req));
      if (!open) return void res.status(204).end();
      res.json(toWorkSessionDto(open));
    },
  };
}
