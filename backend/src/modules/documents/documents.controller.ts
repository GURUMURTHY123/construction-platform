import type { ListDocumentsQuery } from '@site/shared';
import type { Request, Response } from 'express';
import { requireUser } from '../../common/context';
import { badRequest } from '../../common/errors';
import { validatedQuery } from '../../common/http/request';
import { toPageRequest } from '../../common/pagination';
import { toDocumentDto } from './documents.mapper';
import type { DocumentService } from './documents.service';

const SORTABLE_FIELDS = ['createdAt', 'name', 'size', 'category'];

/** A file name that is safe inside a header: plain ASCII fallback plus the real name encoded. */
function contentDisposition(filename: string): string {
  const fallback = filename.replace(/[^A-Za-z0-9._-]/g, '_');
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export function createDocumentController(documents: DocumentService) {
  return {
    async list(req: Request, res: Response) {
      const query = validatedQuery<ListDocumentsQuery>(req);
      const page = await documents.list(
        requireUser(req),
        query,
        toPageRequest(query, SORTABLE_FIELDS, 'createdAt:desc'),
      );
      res.json({ ...page, data: page.data.map(toDocumentDto) });
    },

    async get(req: Request<{ id: string }>, res: Response) {
      res.json(toDocumentDto(await documents.get(requireUser(req), req.params.id)));
    },

    async upload(req: Request, res: Response) {
      const file = req.file;
      if (!file) throw badRequest('FILE_REQUIRED', 'Choose a file to upload (field name "file")');
      const stored = await documents.upload(requireUser(req), req.body, {
        originalName: file.originalname,
        declaredMimeType: file.mimetype,
        size: file.size,
        buffer: file.buffer,
      });
      res.status(201).json(toDocumentDto(stored));
    },

    async download(req: Request<{ id: string }>, res: Response) {
      const file = await documents.download(requireUser(req), req.params.id);
      res.set({
        'Content-Type': file.mimeType,
        'Content-Length': String(file.size),
        'Content-Disposition': contentDisposition(file.filename),
        // Never let a browser guess a different type than the one we decided on.
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      });
      file.stream.on('error', () => res.destroy());
      file.stream.pipe(res);
    },

    async remove(req: Request<{ id: string }>, res: Response) {
      await documents.remove(requireUser(req), req.params.id);
      res.status(204).end();
    },
  };
}
