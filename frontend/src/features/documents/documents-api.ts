import type { DocumentCategory, DocumentDto, DocumentVisibility, Page } from '@site/shared';
import { API_BASE, ApiError, api, refreshSession, tokenStore } from '@/lib/api';

/*
 * The shared api client only speaks JSON (it stringifies every body and reads every response as
 * text), so uploads (multipart) and downloads (binary) use fetch directly here. The auth handling
 * mirrors lib/api.ts: bearer token from the token store, and on a 401 one shared token refresh
 * followed by one retry.
 */

// A type alias (not an interface) so it is assignable to the API client's query-params record.
export type DocumentListFilters = {
  page: number;
  limit: number;
  /** "field:direction", e.g. "createdAt:desc". */
  sort: string;
  q: string;
  projectId: string;
  taskId: string;
  category: DocumentCategory | '';
  visibility: DocumentVisibility | '';
};

export function fetchDocuments(filters: DocumentListFilters, signal?: AbortSignal) {
  return api.get<Page<DocumentDto>>('/documents', { query: filters, signal });
}

export async function deleteDocument(id: string): Promise<void> {
  await api.delete<void>(`/documents/${id}`);
}

// ---- multipart upload and binary download

async function send(path: string, init: RequestInit): Promise<Response> {
  // No Content-Type here: for a FormData body the browser adds it, including the multipart boundary.
  const headers: Record<string, string> = {};
  const token = tokenStore.getAccessToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    return await fetch(`${API_BASE}${path}`, { ...init, headers });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Check your connection.');
  }
}

async function authorizedFetch(path: string, init: RequestInit): Promise<Response> {
  const response = await send(path, init);
  if (response.status !== 401) return response;
  // The access token expired: refresh once (shared with any concurrent requests) and retry.
  if (!(await refreshSession())) return response;
  return send(path, init);
}

/** Turns a failed response into an ApiError using the server's `{ error: {...} }` envelope. */
async function toApiError(response: Response): Promise<ApiError> {
  let envelope: { code?: string; message?: string; details?: unknown } | undefined;
  try {
    envelope = ((await response.json()) as { error?: typeof envelope }).error;
  } catch {
    envelope = undefined;
  }
  return new ApiError(
    response.status,
    envelope?.code ?? 'UNKNOWN_ERROR',
    envelope?.message ?? `Request failed with status ${response.status}`,
    envelope?.details,
  );
}

export interface UploadInput {
  file: File;
  projectId: string;
  category: DocumentCategory;
  /** Left out for contractors: the server always makes their uploads visible to contractors. */
  visibility?: DocumentVisibility;
  taskId?: string;
}

export async function uploadDocument(input: UploadInput): Promise<DocumentDto> {
  const form = new FormData();
  form.append('projectId', input.projectId);
  form.append('category', input.category);
  if (input.visibility) form.append('visibility', input.visibility);
  if (input.taskId) form.append('taskId', input.taskId);
  // The file goes last so the server has read the text fields by the time the file arrives.
  form.append('file', input.file);

  const response = await authorizedFetch('/documents', { method: 'POST', body: form });
  if (!response.ok) throw await toApiError(response);
  return (await response.json()) as DocumentDto;
}

/** Downloads need the bearer token, so a plain <a href> will not work: fetch the bytes instead. */
export async function fetchDocumentBlob(id: string, signal?: AbortSignal): Promise<Blob> {
  const response = await authorizedFetch(`/documents/${id}/download`, { signal });
  if (!response.ok) throw await toApiError(response);
  return response.blob();
}
