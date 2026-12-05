import { Paperclip, Upload } from 'lucide-react';
import { Button } from '@/components/ui';

interface TaskAttachmentsProps {
  taskId: string;
  projectId: string;
}

/**
 * Attachments section of the task drawer.
 *
 * This is deliberately a placeholder: file uploads belong to the Documents feature, which will
 * supply the upload button and the file list for `taskId` / `projectId`. Nothing here talks to
 * the documents API, so the two features can ship independently.
 */
export function TaskAttachments(_props: TaskAttachmentsProps) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-control border border-dashed border-border-strong px-4 py-6 text-center">
      <span
        aria-hidden="true"
        className="flex size-10 items-center justify-center rounded-full bg-surface-sunken text-ink-muted"
      >
        <Paperclip className="size-5" />
      </span>
      <div>
        <p className="text-sm font-medium text-ink">No attachments yet</p>
        <p className="mt-0.5 text-xs text-ink-muted">Uploads are managed in Documents.</p>
      </div>
      <Button variant="secondary" size="sm" disabled leadingIcon={<Upload className="size-4" />}>
        Upload file
      </Button>
    </div>
  );
}
