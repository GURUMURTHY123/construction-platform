import { isValidId } from '../../common/ids';
import type { TenantScope } from '../../common/tenancy';
import { TenantRepository } from '../../common/tenant-repository';
import { WorkSessionModel } from './work-sessions.schema';
import type { WorkSessionDoc } from './work-sessions.schema';

export type WorkSession = WorkSessionDoc & { id: string };

export class WorkSessionRepository extends TenantRepository<WorkSessionDoc> {
  constructor() {
    super(WorkSessionModel);
  }

  /**
   * Closes an open session in one atomic update, computing the minutes from the stored start time in
   * the database, so two clock-outs at once close it once and the duration is never out of step.
   */
  async close(
    scope: TenantScope,
    filter: object,
    now: Date,
    fields: { note: string; forced: boolean; endedBy: string },
  ): Promise<WorkSession | null> {
    const updated = await this.model
      .findOneAndUpdate(
        this.scoped(scope, { ...filter, open: true }),
        [
          {
            $set: {
              open: false,
              endedAt: now,
              minutes: { $round: [{ $divide: [{ $subtract: [now, '$startedAt'] }, 60_000] }, 0] },
              note: fields.note,
              forced: fields.forced,
              endedBy: fields.endedBy,
            },
          },
        ],
        { new: true },
      )
      .lean();
    return this.toPlain(updated);
  }

  /** User ids clocked in on each of these tasks (for the board's "working on it" marker). */
  async openByTask(scope: TenantScope, taskIds: string[]): Promise<Map<string, string[]>> {
    const byTask = new Map<string, string[]>();
    const ids = taskIds.filter(isValidId);
    if (ids.length === 0) return byTask;
    const rows = await this.model
      .find(this.scoped(scope, { taskId: { $in: ids }, open: true }))
      .select('taskId userId')
      .lean<Array<{ taskId: string; userId: string }>>();
    for (const row of rows) byTask.set(row.taskId, [...(byTask.get(row.taskId) ?? []), row.userId]);
    return byTask;
  }
}
