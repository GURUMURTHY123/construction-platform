import type { Clock } from '../../common/ports';
import type { NotificationService } from './notifications.service';
import { TaskModel } from '../tasks/tasks.schema';
import { MilestoneModel } from '../projects/plan.schema';
import { ProjectModel } from '../projects/projects.schema';

const DAY = 86_400_000;
const dayKey = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Periodic job: warns assignees about tasks due within 24 hours and project managers about milestones
 * due within 48 hours. It is a system job that looks across every organization on purpose (it queries the
 * models directly rather than through the tenant-scoped repositories), and each warning carries a
 * per-day dedupe key so running it every few minutes never repeats a warning.
 */
export class DeadlineScanner {
  constructor(
    private readonly notifications: NotificationService,
    private readonly clock: Clock,
  ) {}

  async scan(now: Date = this.clock.now()): Promise<number> {
    return (await this.scanTasks(now)) + (await this.scanMilestones(now));
  }

  private async scanTasks(now: Date): Promise<number> {
    const due = await TaskModel.find({
      assigneeId: { $ne: null },
      status: { $ne: 'DONE' },
      dueDate: { $gte: now, $lte: new Date(now.getTime() + DAY) },
    }).lean();
    let created = 0;
    for (const task of due) {
      const sent = await this.notifications.notify(task.organizationId, {
        userId: task.assigneeId!,
        type: 'DEADLINE_APPROACHING',
        title: 'Task due within 24 hours',
        body: task.title,
        priority: 'HIGH',
        resource: { type: 'task', id: String(task._id), projectId: task.projectId },
        dedupeKey: `deadline:task:${task._id}:${dayKey(now)}`,
      });
      if (sent) created++;
    }
    return created;
  }

  private async scanMilestones(now: Date): Promise<number> {
    const due = await MilestoneModel.find({
      status: { $ne: 'COMPLETED' },
      dueDate: { $gte: now, $lte: new Date(now.getTime() + 2 * DAY) },
    }).lean();
    let created = 0;
    for (const milestone of due) {
      const project = await ProjectModel.findById(milestone.projectId).lean();
      for (const member of project?.team.filter((m) => m.projectRole === 'MANAGER') ?? []) {
        const sent = await this.notifications.notify(milestone.organizationId, {
          userId: member.userId,
          type: 'DEADLINE_APPROACHING',
          title: 'Milestone due within 48 hours',
          body: milestone.name,
          priority: 'HIGH',
          resource: {
            type: 'milestone',
            id: String(milestone._id),
            projectId: milestone.projectId,
          },
          dedupeKey: `deadline:milestone:${milestone._id}:${dayKey(now)}`,
        });
        if (sent) created++;
      }
    }
    return created;
  }
}
