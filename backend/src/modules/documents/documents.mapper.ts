import type { DocumentDto } from '@site/shared';
import type { StoredDocument } from './documents.repository';

/** The storage key is internal and never leaves the server. */
export const toDocumentDto = (d: StoredDocument): DocumentDto => ({
  id: d.id,
  projectId: d.projectId,
  taskId: d.taskId,
  category: d.category,
  visibility: d.visibility,
  name: d.name,
  mimeType: d.mimeType,
  size: d.size,
  uploadedBy: { id: d.uploadedBy, name: d.uploadedByName },
  createdAt: d.createdAt.toISOString(),
});
