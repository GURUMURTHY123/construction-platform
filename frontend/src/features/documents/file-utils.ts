import { DOCUMENT_EXTENSIONS, MAX_DOCUMENT_BYTES, type DocumentCategory } from '@site/shared';
import { ApiError } from '@/lib/api';
import { CATEGORY_LABELS } from './labels';

/** 1536 -> "1.5 KB". Uses 1024-based units, like most file managers. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}

/** "Site Plan.PDF" -> "pdf". Empty when the name has no extension. */
export function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot === -1 ? '' : fileName.slice(dot + 1).toLowerCase();
}

function listExtensions(category: DocumentCategory): string {
  return DOCUMENT_EXTENSIONS[category].map((ext) => ext.toUpperCase()).join(', ');
}

/** The value for <input accept>: ".pdf,.png". It is only a hint, so files are still checked. */
export function acceptAttribute(category: DocumentCategory): string {
  return DOCUMENT_EXTENSIONS[category].map((ext) => `.${ext}`).join(',');
}

/**
 * Checks a chosen file against the same limits the server enforces, so people get an instant,
 * specific message instead of waiting for an upload to fail. Returns null when the file is fine.
 * (The server still checks the real content, which the browser cannot do.)
 */
export function validateFile(file: File, category: DocumentCategory): string | null {
  if (file.size === 0) return 'This file is empty. Choose a different file.';
  if (file.size > MAX_DOCUMENT_BYTES) {
    return `This file is ${formatBytes(file.size)}. Files can be at most ${formatBytes(MAX_DOCUMENT_BYTES)}.`;
  }
  if (!DOCUMENT_EXTENSIONS[category].includes(extensionOf(file.name))) {
    return `${CATEGORY_LABELS[category]} files must be ${listExtensions(category)}. Choose a different file or category.`;
  }
  return null;
}

/** A readable message for each error code the upload endpoint can answer with. */
export function describeUploadError(error: unknown): string {
  if (!(error instanceof ApiError)) return 'The upload failed. Please try again.';
  switch (error.code) {
    case 'FILE_TOO_LARGE':
      return `This file is too large. Files can be at most ${formatBytes(MAX_DOCUMENT_BYTES)}.`;
    case 'FILE_TYPE_NOT_ALLOWED': {
      const allowed = (error.details as { allowed?: unknown } | undefined)?.allowed;
      const list = Array.isArray(allowed) ? ` Allowed types: ${allowed.join(', ')}.` : '';
      return `This type of file is not allowed for the chosen category.${list}`;
    }
    case 'FILE_CONTENT_MISMATCH':
      return 'The file contents do not match its extension. Check that it is not renamed or corrupted.';
    case 'FILE_EMPTY':
      return 'This file is empty. Choose a different file.';
    case 'TASK_NOT_IN_PROJECT':
      return 'That task does not belong to this project.';
    case 'FILE_REQUIRED':
      return 'Choose a file to upload.';
    case 'NETWORK_ERROR':
      return error.message;
    default:
      if (error.status === 403) return 'You are not allowed to upload this kind of file.';
      if (error.status === 404) return 'That project or task could not be found.';
      return error.message;
  }
}

/**
 * Saves a blob as a file through a temporary link. The object URL is revoked afterwards so the
 * browser can free the memory; the short delay lets the download start first.
 */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
