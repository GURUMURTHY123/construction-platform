import { useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import type { DocumentDto } from '@site/shared';
import { ConfirmDialog, IconButton } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { useDeleteDocument, useDownloadDocument } from '../queries';

/**
 * Download and delete buttons for one document. Delete is offered to the person who uploaded the
 * file and to anyone with full documents access: the same rule the server enforces.
 */
export function DocumentActions({ document }: { document: DocumentDto }) {
  const { user, can } = useAuth();
  const [confirming, setConfirming] = useState(false);
  const download = useDownloadDocument();
  const remove = useDeleteDocument();

  const canDelete = document.uploadedBy.id === user?.id || can('documents', 'FULL');

  return (
    <div className="flex items-center justify-end gap-1">
      <IconButton
        aria-label={`Download ${document.name}`}
        icon={<Download className="size-4" />}
        disabled={download.isPending}
        onClick={() => download.mutate(document)}
      />
      {canDelete && (
        <IconButton
          aria-label={`Delete ${document.name}`}
          icon={<Trash2 className="size-4" />}
          onClick={() => setConfirming(true)}
        />
      )}
      <ConfirmDialog
        open={confirming}
        title="Delete this document?"
        description={`"${document.name}" will be removed for everyone. This cannot be undone.`}
        confirmLabel="Delete document"
        tone="danger"
        loading={remove.isPending}
        onConfirm={() => remove.mutate(document, { onSuccess: () => setConfirming(false) })}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
