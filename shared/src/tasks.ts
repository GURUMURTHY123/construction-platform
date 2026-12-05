import { z } from 'zod';
import { objectIdSchema, paginationQuerySchema } from './common';

export const TASK_STATUSES = ['TODO', 'IN_PROGRESS', 'REVIEW', 'DONE'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

const nullableId = objectIdSchema.nullable();
const nullableDate = z.coerce.date().nullable();

export const createTaskSchema = z.object({
  projectId: objectIdSchema,
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(4000).default(''),
  priority: z.enum(TASK_PRIORITIES).default('MEDIUM'),
  dueDate: nullableDate.default(null),
  assigneeId: nullableId.default(null),
  contractorId: nullableId.default(null),
  milestoneId: nullableId.default(null),
  dependsOn: z.array(objectIdSchema).max(20).default([]),
});
export type CreateTaskInput = z.infer<typeof createTaskSchema>;

/** Strict: status changes only go through the move endpoint, so no field can bypass the dependency rules. */
export const updateTaskSchema = z
  .object({
    version: z.number().int().min(0),
    title: z.string().trim().min(2).max(160).optional(),
    description: z.string().trim().max(4000).optional(),
    priority: z.enum(TASK_PRIORITIES).optional(),
    dueDate: nullableDate.optional(),
    assigneeId: nullableId.optional(),
    contractorId: nullableId.optional(),
    milestoneId: nullableId.optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).length > 1, 'Nothing to update');
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

/** `prevId` / `nextId` are the cards directly above and below the drop position in the target column. */
export const moveTaskSchema = z
  .object({
    version: z.number().int().min(0),
    status: z.enum(TASK_STATUSES),
    prevId: objectIdSchema.optional(),
    nextId: objectIdSchema.optional(),
  })
  .strict();
export type MoveTaskInput = z.infer<typeof moveTaskSchema>;

export const setDependenciesSchema = z
  .object({
    version: z.number().int().min(0),
    dependsOn: z
      .array(objectIdSchema)
      .max(20)
      .refine((ids) => new Set(ids).size === ids.length, 'Duplicate dependency'),
  })
  .strict();
export type SetDependenciesInput = z.infer<typeof setDependenciesSchema>;

export const listTasksQuerySchema = paginationQuerySchema.extend({
  projectId: objectIdSchema.optional(),
  status: z.enum(TASK_STATUSES).optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  assigneeId: objectIdSchema.optional(),
  contractorId: objectIdSchema.optional(),
  milestoneId: objectIdSchema.optional(),
  dueBefore: z.coerce.date().optional(),
  dueAfter: z.coerce.date().optional(),
  overdue: z.enum(['true']).optional(),
  mine: z.enum(['true']).optional(),
});
export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>;

export const createCommentSchema = z.object({ body: z.string().trim().min(1).max(2000) });
export type CreateCommentInput = z.infer<typeof createCommentSchema>;

export interface TaskDto {
  id: string;
  projectId: string;
  milestoneId: string | null;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  position: number;
  dueDate: string | null;
  assigneeId: string | null;
  contractorId: string | null;
  dependsOn: string[];
  /** Prerequisites that are not DONE yet (so the card shows a lock). */
  blockedBy: string[];
  completedAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface CommentDto {
  id: string;
  taskId: string;
  projectId: string;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: string;
}

export interface ProjectMemberDto {
  userId: string;
  name: string;
  roleKey: string;
  projectRole: 'MANAGER' | 'ENGINEER';
}
