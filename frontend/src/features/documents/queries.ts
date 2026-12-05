import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { DocumentDto, Page, ProjectDto } from '@site/shared';
import { useToast } from '@/components/ui';
import { useSocketEvent } from '@/features/realtime/SocketProvider';
import { api, ApiError } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import {
  deleteDocument,
  fetchDocumentBlob,
  fetchDocuments,
  uploadDocument,
  type DocumentListFilters,
} from './documents-api';
import { saveBlob } from './file-utils';

/** One page of documents. The previous page stays on screen while the next one loads. */
export function useDocuments(filters: DocumentListFilters) {
  return useQuery({
    queryKey: qk.documents.list({ ...filters }),
    queryFn: ({ signal }) => fetchDocuments(filters, signal),
    placeholderData: keepPreviousData,
  });
}

const PROJECT_OPTION_FILTERS = { limit: 100 };

/** Projects for the filter and upload selects (the API allows at most 100 per page). */
export function useProjectOptions() {
  return useQuery({
    // The extra `purpose` keeps this separate from the projects screen's own cache entries.
    queryKey: qk.projects.list({ ...PROJECT_OPTION_FILTERS, purpose: 'document-select' }),
    queryFn: ({ signal }) =>
      api.get<Page<ProjectDto>>('/projects', { query: PROJECT_OPTION_FILTERS, signal }),
    select: (page) => page.data,
    staleTime: 60_000,
  });
}

/** Refreshes every documents list (page, project tab, task drawer) when anyone uploads or deletes. */
export function useDocumentEvents(): void {
  const queryClient = useQueryClient();
  const refresh = () => void queryClient.invalidateQueries({ queryKey: qk.documents.all });
  useSocketEvent('document.uploaded', refresh);
  useSocketEvent('document.deleted', refresh);
}

export function useUploadDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: uploadDocument,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.documents.all }),
  });
}

export function useDeleteDocument() {
  const queryClient = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (document: DocumentDto) => deleteDocument(document.id),
    onSuccess: (_result, document) => {
      toast.success('Document deleted', document.name);
      return queryClient.invalidateQueries({ queryKey: qk.documents.all });
    },
    onError: (error) => {
      toast.error('Could not delete the document', errorMessage(error));
      // The file may already be gone (deleted by someone else): refresh so the list is truthful.
      void queryClient.invalidateQueries({ queryKey: qk.documents.all });
    },
  });
}

/** Fetches the file with the user's token and hands it to the browser as a download. */
export function useDownloadDocument() {
  const toast = useToast();
  return useMutation({
    mutationFn: async (document: DocumentDto) =>
      saveBlob(await fetchDocumentBlob(document.id), document.name),
    onError: (error) => toast.error('Could not download the file', errorMessage(error)),
  });
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 403) return 'You are not allowed to do that.';
  if (error instanceof ApiError && error.status === 404) return 'This document no longer exists.';
  return error instanceof ApiError ? error.message : 'Something went wrong. Please try again.';
}
