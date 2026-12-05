import type { EventBus } from '../../common/events';
import type { CommentRepository } from './tasks.repository';

/**
 * When a task is deleted its comments go with it. Done by listening for the event, so the task service
 * does not need to know that comments exist.
 */
export function registerCommentCleanup(bus: EventBus, comments: CommentRepository): () => void {
  return bus.subscribe('task.deleted', async (event) => {
    const { id } = event.payload as { id: string };
    await comments.deleteForTask({ organizationId: event.organizationId }, id);
  });
}
