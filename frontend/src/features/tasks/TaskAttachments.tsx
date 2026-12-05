import { useState } from 'react';
import { Paperclip, Upload } from 'lucide-react';
import { Button, ErrorState, Skeleton } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { DocumentActions } from '@/features/documents/components/DocumentActions';
import { DocumentIcon } from '@/features/documents/components/DocumentIcon';
import { UploadDialog } from '@/features/documents/components/UploadDialog';
import { formatBytes } from '@/features/documents/file-utils';
import { useDocumentEvents, useDocuments } from '@/features/documents/queries';
import { formatDate } from '@/lib/format';

interface TaskAttachmentsProps {
  taskId: string;
  projectId: string;
}

// A task rarely has more than a handful of files, so one page is enough for the drawer.
const ATTACHMENT_LIMIT = 50;

/**
 * Attachments section of the task drawer: the documents linked to this task, with upload,
 * download and delete. It reuses the Documents feature's upload dialog and row actions, so the
 * same rules apply (contractors upload photos only; delete for the uploader or a manager).
 */
export function TaskAttachments({ taskId, projectId }: TaskAttachmentsProps) {
  const { can } = useAuth();
  const [uploading, setUploading] = useState(false);
  const canUpload = can('documents', 'EDIT');

  const query = useDocuments({
    page: 1,
    limit: ATTACHMENT_LIMIT,
    sort: 'createdAt:desc',
    q: '',
    projectId: '',
    taskId,
    category: '',
    visibility: '',
  });
  useDocumentEvents();

  return (
    <div className="flex flex-col gap-3">
      {query.isPending ? (
        <div role="status" aria-label="Loading attachments" className="flex flex-col gap-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : query.isError ? (
        <ErrorState
          className="py-6"
          message="We could not load the attachments."
          onRetry={() => void query.refetch()}
        />
      ) : query.data.data.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-control border border-dashed border-border-strong px-4 py-6 text-center">
          <span
            aria-hidden="true"
            className="flex size-10 items-center justify-center rounded-full bg-surface-sunken text-ink-muted"
          >
            <Paperclip className="size-5" />
          </span>
          <p className="text-sm font-medium text-ink">No attachments yet</p>
        </div>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-control border">
          {query.data.data.map((document) => (
            <li key={document.id} className="flex items-center gap-3 px-3 py-2">
              <DocumentIcon document={document} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink" title={document.name}>
                  {document.name}
                </p>
                <p className="truncate text-xs text-ink-muted">
                  {formatBytes(document.size)} &middot; {document.uploadedBy.name} &middot;{' '}
                  {formatDate(document.createdAt)}
                </p>
              </div>
              <DocumentActions document={document} />
            </li>
          ))}
        </ul>
      )}

      {canUpload && (
        <div>
          <Button
            variant="secondary"
            size="sm"
            leadingIcon={<Upload className="size-4" />}
            onClick={() => setUploading(true)}
          >
            Upload file
          </Button>
        </div>
      )}

      {canUpload && uploading && (
        <UploadDialog projectId={projectId} taskId={taskId} onClose={() => setUploading(false)} />
      )}
    </div>
  );
}
