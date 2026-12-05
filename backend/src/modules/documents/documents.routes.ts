import { Router } from 'express';
import { listDocumentsQuerySchema, uploadDocumentSchema } from '@site/shared';
import { requirePermission } from '../../common/http/require-permission';
import { validate } from '../../common/http/validate';
import type { createDocumentController } from './documents.controller';
import { uploadSingleFile } from './upload-middleware';

type DocumentController = ReturnType<typeof createDocumentController>;

const canView = requirePermission('documents', 'VIEW');
const canUpload = requirePermission('documents', 'EDIT');

/** Routes under /documents. */
export function buildDocumentsRouter(controller: DocumentController): Router {
  const router = Router();
  router.get('/', canView, validate({ query: listDocumentsQuerySchema }), controller.list);
  router.post(
    '/',
    canUpload,
    uploadSingleFile,
    validate({ body: uploadDocumentSchema }),
    controller.upload,
  );
  router.get('/:id', canView, controller.get);
  router.get('/:id/download', canView, controller.download);
  // Who may delete (the uploader, or a manager) depends on the document, so the service decides.
  router.delete('/:id', canView, controller.remove);
  return router;
}
