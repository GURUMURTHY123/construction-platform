import { DOCUMENT_EXTENSIONS, MAX_DOCUMENT_BYTES } from '@site/shared';
import type { DocumentCategory } from '@site/shared';
import { AppError, unprocessable } from '../../common/errors';

export interface IncomingFile {
  originalName: string;
  /** What the browser claimed. Never trusted on its own. */
  declaredMimeType: string;
  size: number;
  buffer: Buffer;
}

export interface CheckedFile {
  extension: string;
  /** The type we serve the file as, decided by us from the extension, not by the client. */
  mimeType: string;
  /** The name with path parts and odd characters removed. */
  displayName: string;
}

const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  txt: 'text/plain',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

/** Other spellings browsers send for the same type. */
const MIME_ALIASES: Record<string, string[]> = {
  'image/jpeg': ['image/jpg', 'image/pjpeg'],
  'text/plain': ['text/plain; charset=utf-8'],
};

const startsWith = (buffer: Buffer, bytes: number[], offset = 0) =>
  bytes.every((byte, i) => buffer[offset + i] === byte);

/** Does the file's real content look like what its extension says? */
const CONTENT_CHECKS: Record<string, (buffer: Buffer) => boolean> = {
  pdf: (b) => startsWith(b, [0x25, 0x50, 0x44, 0x46, 0x2d]), // %PDF-
  png: (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  jpg: (b) => startsWith(b, [0xff, 0xd8, 0xff]),
  jpeg: (b) => startsWith(b, [0xff, 0xd8, 0xff]),
  // RIFF....WEBP
  webp: (b) =>
    startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x45, 0x42, 0x50], 8),
  // A .docx is a zip file with a word/ folder inside.
  docx: (b) => startsWith(b, [0x50, 0x4b, 0x03, 0x04]) && b.includes('word/'),
  txt: (b) => {
    if (b.subarray(0, 8192).includes(0)) return false; // NUL bytes mean binary data
    try {
      new TextDecoder('utf-8', { fatal: true }).decode(b);
      return true;
    } catch {
      return false;
    }
  },
};

/** Removes folders, control characters and characters that are unsafe in file names. */
export function sanitizeFileName(name: string): string {
  const base = name.replace(/\\/g, '/').split('/').pop() ?? '';
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '');
  const trimmed = cleaned.replace(/\s+/g, ' ').trim().replace(/^\.+/, '');
  if (!trimmed) return 'file';
  if (trimmed.length <= 120) return trimmed;
  const dot = trimmed.lastIndexOf('.');
  const ext = dot > 0 ? trimmed.slice(dot) : '';
  return trimmed.slice(0, 120 - ext.length) + ext;
}

/**
 * Decides whether an uploaded file may be stored. Three independent checks, because each can be fooled
 * alone: the size, the extension allowed for the category, and the file's actual bytes (so a text file
 * renamed to .png is refused even though its name and the browser's claim both say image).
 */
export class FileValidator {
  validate(file: IncomingFile, category: DocumentCategory): CheckedFile {
    if (file.size === 0) throw unprocessable('FILE_EMPTY', 'The file is empty');
    if (file.size > MAX_DOCUMENT_BYTES) {
      throw new AppError(413, 'FILE_TOO_LARGE', 'Files can be at most 10 MB', {
        maxBytes: MAX_DOCUMENT_BYTES,
      });
    }

    const displayName = sanitizeFileName(file.originalName);
    const dot = displayName.lastIndexOf('.');
    const extension = dot > 0 ? displayName.slice(dot + 1).toLowerCase() : '';
    const allowed = DOCUMENT_EXTENSIONS[category];
    if (!allowed.includes(extension)) {
      throw unprocessable(
        'FILE_TYPE_NOT_ALLOWED',
        `A ${category.toLowerCase()} can be: ${allowed.join(', ')}`,
        { allowed },
      );
    }

    const mimeType = MIME_BY_EXTENSION[extension]!;
    const declared = file.declaredMimeType.toLowerCase();
    const declaredOk =
      declared === mimeType ||
      declared === 'application/octet-stream' ||
      (MIME_ALIASES[mimeType] ?? []).includes(declared);
    if (!declaredOk || !CONTENT_CHECKS[extension]!(file.buffer)) {
      throw unprocessable(
        'FILE_CONTENT_MISMATCH',
        `The file's content does not match its .${extension} type`,
      );
    }
    return { extension: extension === 'jpeg' ? 'jpg' : extension, mimeType, displayName };
  }
}
