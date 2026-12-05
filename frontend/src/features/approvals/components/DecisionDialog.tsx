import { useId, useRef, useState, type FormEvent } from 'react';
import { decisionSchema } from '@site/shared';
import { Button, Field, Modal, Textarea } from '@/components/ui';
import { FormBanner } from '@/features/inventory/components/FormBanner';

interface DecisionDialogProps {
  decision: 'APPROVE' | 'REJECT';
  title: string;
  submitting: boolean;
  /** A readable failure from the server, shown inside the dialog. */
  serverError: string | null;
  onSubmit: (comment: string | undefined) => void;
  onClose: () => void;
}

/** Approve or reject with an optional (approve) or required (reject) comment. */
export function DecisionDialog({
  decision,
  title,
  submitting,
  serverError,
  onSubmit,
  onClose,
}: DecisionDialogProps) {
  const formId = useId();
  const commentRef = useRef<HTMLTextAreaElement>(null);
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const rejecting = decision === 'REJECT';

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    // The same schema as the server: a rejection needs a comment of at least 3 characters.
    const trimmed = comment.trim();
    const parsed = decisionSchema.safeParse({ decision, comment: trimmed || undefined });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check your comment and try again');
      commentRef.current?.focus();
      return;
    }
    setError(null);
    onSubmit(parsed.data.comment);
  };

  return (
    <Modal
      open
      size="sm"
      onClose={submitting ? () => undefined : onClose}
      title={rejecting ? 'Reject this request' : 'Approve this request'}
      description={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            variant={rejecting ? 'danger' : 'primary'}
            loading={submitting}
          >
            {rejecting ? 'Confirm rejection' : 'Confirm approval'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="grid gap-4">
        {serverError && <FormBanner>{serverError}</FormBanner>}
        <Field
          label={rejecting ? 'Reason for rejecting' : 'Comment'}
          required={rejecting}
          error={error ?? undefined}
          hint={
            rejecting
              ? 'The requester will see this. At least 3 characters.'
              : 'Optional. Visible in the approval history.'
          }
        >
          <Textarea
            ref={commentRef}
            rows={4}
            value={comment}
            maxLength={1000}
            onChange={(event) => setComment(event.target.value)}
            data-autofocus
          />
        </Field>
      </form>
    </Modal>
  );
}
