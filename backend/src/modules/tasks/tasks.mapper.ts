import type { CommentDto, TaskDto } from '@site/shared';
import type { Comment, Task } from './tasks.repository';

export type TaskView = Task & { blockedBy: string[]; clockedInUserIds: string[] };

export const toTaskDto = (t: TaskView): TaskDto => ({
  id: t.id,
  projectId: t.projectId,
  milestoneId: t.milestoneId,
  title: t.title,
  description: t.description,
  status: t.status,
  priority: t.priority,
  position: t.position,
  dueDate: t.dueDate ? t.dueDate.toISOString() : null,
  assigneeId: t.assigneeId,
  contractorId: t.contractorId,
  dependsOn: t.dependsOn,
  blockedBy: t.blockedBy,
  clockedInUserIds: t.clockedInUserIds,
  completedAt: t.completedAt ? t.completedAt.toISOString() : null,
  version: t.version,
  createdAt: t.createdAt.toISOString(),
  updatedAt: t.updatedAt.toISOString(),
});

export const toCommentDto = (c: Comment): CommentDto => ({
  id: c.id,
  taskId: c.taskId,
  projectId: c.projectId,
  authorId: c.authorId,
  authorName: c.authorName,
  body: c.body,
  createdAt: c.createdAt.toISOString(),
});
