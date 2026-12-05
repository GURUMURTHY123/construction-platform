import multer, { MulterError } from 'multer';
import type { RequestHandler } from 'express';
import { MAX_DOCUMENT_BYTES } from '@site/shared';
import { AppError, badRequest } from '../../common/errors';

// Files are held in memory just long enough to be checked and handed to storage (10 MB at most).
// `defParamCharset` is supported by multer 2 but missing from its type definitions.
const options: multer.Options & { defParamCharset: string } = {
  storage: multer.memoryStorage(),
  // One byte over the limit, so the validator (not multer) reports exactly-too-large files consistently.
  limits: { fileSize: MAX_DOCUMENT_BYTES + 1, files: 1, fields: 10, fieldSize: 1024 },
  defParamCharset: 'utf8',
};
const uploader = multer(options);

/** Reads one file from the multipart field `file` and turns upload library errors into API errors. */
export const uploadSingleFile: RequestHandler = (req, res, next) => {
  uploader.single('file')(req, res, (error: unknown) => {
    if (!error) return next();
    if (error instanceof MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        return next(
          new AppError(413, 'FILE_TOO_LARGE', 'Files can be at most 10 MB', {
            maxBytes: MAX_DOCUMENT_BYTES,
          }),
        );
      }
      return next(badRequest('INVALID_UPLOAD', error.message));
    }
    next(error);
  });
};
