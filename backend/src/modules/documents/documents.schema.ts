import mongoose, { Schema } from 'mongoose';
import type { Model } from 'mongoose';
import { DOCUMENT_CATEGORIES, DOCUMENT_VISIBILITIES } from '@site/shared';
import type { DocumentCategory, DocumentVisibility } from '@site/shared';

export interface DocumentDoc {
  organizationId: string;
  projectId: string;
  /** Set when the file is an attachment of a task. */
  taskId: string | null;
  category: DocumentCategory;
  visibility: DocumentVisibility;
  /** Cleaned-up original name, for display and for the download's file name. */
  name: string;
  mimeType: string;
  size: number;
  /** Where the bytes live in storage: `<organization>/<project>/<uuid>.<ext>`. Never built from user input. */
  storageKey: string;
  uploadedBy: string;
  uploadedByName: string;
  createdAt: Date;
}

const documentSchema = new Schema<DocumentDoc>(
  {
    organizationId: { type: String, required: true },
    projectId: { type: String, required: true },
    taskId: { type: String, default: null },
    category: { type: String, enum: DOCUMENT_CATEGORIES, required: true },
    visibility: { type: String, enum: DOCUMENT_VISIBILITIES, default: 'INTERNAL' },
    name: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true, min: 1 },
    storageKey: { type: String, required: true },
    uploadedBy: { type: String, required: true },
    uploadedByName: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
// The project's document list, newest first, optionally by category; a task's attachments.
documentSchema.index({ organizationId: 1, projectId: 1, createdAt: -1 });
documentSchema.index({ organizationId: 1, projectId: 1, category: 1, createdAt: -1 });
documentSchema.index({ organizationId: 1, taskId: 1 });

export const DocumentModel: Model<DocumentDoc> =
  (mongoose.models.Document as Model<DocumentDoc> | undefined) ??
  mongoose.model<DocumentDoc>('Document', documentSchema);
