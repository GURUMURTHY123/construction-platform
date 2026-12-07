import { TenantRepository } from '../../common/tenant-repository';
import type { TenantScope } from '../../common/tenancy';
import { CommentModel, TaskModel } from './tasks.schema';
import type { CommentDoc, TaskDoc } from './tasks.schema';

export type Task = TaskDoc & { id: string };
export type Comment = CommentDoc & { id: string };

/** Distance between neighbours when a column is first numbered or renumbered. */
export const POSITION_STEP = 1024;

export class TaskRepository extends TenantRepository<TaskDoc> {
  constructor() {
    super(TaskModel);
  }

  /** Position for a card appended to the end of a column. */
  async nextPositionInColumn(
    scope: TenantScope,
    projectId: string,
    status: string,
  ): Promise<number> {
    const last = await this.model
      .findOne(this.scoped(scope, { projectId, status }))
      .sort({ position: -1 })
      .select('position')
      .lean<{ position: number } | null>();
    return (last?.position ?? 0) + POSITION_STEP;
  }

  /** Tasks that list `taskId` as a prerequisite. */
  findDependents(scope: TenantScope, taskId: string): Promise<Task[]> {
    return this.findMany(scope, { dependsOn: taskId });
  }

  async removeDependency(scope: TenantScope, taskId: string): Promise<void> {
    await this.model.updateMany(this.scoped(scope, { dependsOn: taskId }), {
      $pull: { dependsOn: taskId },
      $inc: { version: 1 },
    });
  }

  /** Renumber one column in its current order. Positions only: versions are untouched on purpose. */
  async renumberColumn(scope: TenantScope, projectId: string, status: string): Promise<void> {
    const rows = await this.model
      .find(this.scoped(scope, { projectId, status }))
      .sort({ position: 1, _id: 1 })
      .select('_id')
      .lean();
    if (rows.length === 0) return;
    await this.model.bulkWrite(
      rows.map((row, index) => ({
        updateOne: {
          filter: { _id: row._id },
          update: { $set: { position: (index + 1) * POSITION_STEP } },
        },
      })),
    );
  }

  async findDependencyStatuses(
    scope: TenantScope,
    ids: string[],
  ): Promise<Array<{ id: string; status: Task['status'] }>> {
    if (ids.length === 0) return [];
    const rows = await this.model
      .find(this.scoped(scope, { _id: { $in: ids } }))
      .select('_id status')
      .lean<{ _id: unknown; status: Task['status'] }[]>();
    return rows.map((row) => ({ id: String(row._id), status: row.status }));
  }
}

export class CommentRepository extends TenantRepository<CommentDoc> {
  constructor() {
    super(CommentModel);
  }

  async deleteForTask(scope: TenantScope, taskId: string): Promise<void> {
    await this.model.deleteMany(this.scoped(scope, { taskId }));
  }
}
