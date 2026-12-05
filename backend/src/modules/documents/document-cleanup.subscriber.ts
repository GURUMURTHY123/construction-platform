import type { EventBus } from '../../common/events';
import type { DocumentService } from './documents.service';

/** When a task is deleted its attachments (records and files) go with it. */
export function registerDocumentCleanup(bus: EventBus, documents: DocumentService): () => void {
  return bus.subscribe('task.deleted', async (event) => {
    const { id } = event.payload as { id: string };
    await documents.removeForTask(event.organizationId, id);
  });
}
