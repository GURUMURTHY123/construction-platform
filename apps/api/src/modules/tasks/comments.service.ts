import type { AuthUser } from '../../core/context';
import type { EventBus } from '../../core/events';
import type { Page, PageRequest } from '../../core/pagination';
import { scopeOf } from '../../core/tenancy';
import { toCommentDto } from './tasks.mapper';
import type { Comment, CommentRepository } from './tasks.repository';
import type { MutationMeta, TaskService } from './tasks.service';

/** Comments are append-only, so they never conflict; anyone who may see the task may comment on it. */
export class CommentService {
  constructor(
    private readonly comments: CommentRepository,
    private readonly tasks: TaskService,
    private readonly bus: EventBus,
  ) {}

  async list(user: AuthUser, taskId: string, page: PageRequest): Promise<Page<Comment>> {
    await this.tasks.getVisible(user, taskId);
    return this.comments.page(scopeOf(user), { taskId }, page);
  }

  async add(
    user: AuthUser,
    taskId: string,
    body: string,
    meta: MutationMeta = {},
  ): Promise<Comment> {
    const task = await this.tasks.getVisible(user, taskId);
    const comment = await this.comments.insert(scopeOf(user), {
      projectId: task.projectId,
      taskId,
      authorId: user.id,
      authorName: user.name,
      body,
    });
    await this.bus.publish({
      type: 'comment.created',
      organizationId: comment.organizationId,
      actorId: user.id,
      projectId: task.projectId,
      payload: {
        comment: toCommentDto(comment),
        taskId,
        taskTitle: task.title,
        assigneeId: task.assigneeId,
        contractorId: task.contractorId,
        clientMutationId: meta.clientMutationId,
      },
    });
    return comment;
  }
}
