import { z } from 'zod';
import { objectIdSchema, paginationQuerySchema } from './common';

export const DOCUMENT_CATEGORIES = ['BLUEPRINT', 'INVOICE', 'PHOTO', 'OTHER'] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

/** INTERNAL documents are for staff only; CONTRACTOR documents are also visible to assigned contractors. */
export const DOCUMENT_VISIBILITIES = ['INTERNAL', 'CONTRACTOR'] as const;
export type DocumentVisibility = (typeof DOCUMENT_VISIBILITIES)[number];

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

/** File extensions accepted for each category (the server also checks the file's real content). */
export const DOCUMENT_EXTENSIONS: Record<DocumentCategory, readonly string[]> = {
  BLUEPRINT: ['pdf', 'png', 'jpg', 'jpeg'],
  INVOICE: ['pdf'],
  PHOTO: ['png', 'jpg', 'jpeg', 'webp'],
  OTHER: ['pdf', 'png', 'jpg', 'jpeg', 'txt', 'docx'],
};

/** The text fields sent next to the file in a multipart upload. */
export const uploadDocumentSchema = z
  .object({
    projectId: objectIdSchema,
    // Multipart forms send an empty string for "nothing chosen".
    taskId: z.preprocess((v) => (v === '' ? undefined : v), objectIdSchema.optional()),
    category: z.enum(DOCUMENT_CATEGORIES),
    visibility: z.enum(DOCUMENT_VISIBILITIES).default('INTERNAL'),
  })
  .strict();
export type UploadDocumentInput = z.infer<typeof uploadDocumentSchema>;

export const listDocumentsQuerySchema = paginationQuerySchema.extend({
  projectId: objectIdSchema.optional(),
  taskId: objectIdSchema.optional(),
  category: z.enum(DOCUMENT_CATEGORIES).optional(),
  visibility: z.enum(DOCUMENT_VISIBILITIES).optional(),
});
export type ListDocumentsQuery = z.infer<typeof listDocumentsQuerySchema>;

export interface DocumentDto {
  id: string;
  projectId: string;
  taskId: string | null;
  category: DocumentCategory;
  visibility: DocumentVisibility;
  /** The cleaned-up name shown to people. The file itself is stored under a generated key. */
  name: string;
  mimeType: string;
  size: number;
  uploadedBy: { id: string; name: string };
  createdAt: string;
}
