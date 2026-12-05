import { useId, useState, type FormEvent } from 'react';
import { createInvoiceSchema, roundMoney, updateInvoiceSchema } from '@site/shared';
import type { AssignmentDto, InvoiceDto } from '@site/shared';
import { Button, Field, Input, Modal, Select, Textarea, useToast } from '@/components/ui';
import { projectLabel, useProjectLookup } from '@/features/contractors/api';
import { InlineAlert } from '@/features/contractors/components/InlineAlert';
import { apiErrorMessage, conflictCurrent, detailNumber } from '@/features/contractors/lib/errors';
import {
  numberOrUndefined,
  validateInput,
  type FieldErrors,
} from '@/features/contractors/lib/validation';
import { formatCurrency } from '@/lib/format';
import { useCreateInvoice, useMyActiveAssignments, useUpdateInvoice } from '../api';

const LABELS = { assignmentId: 'Assignment', amount: 'Amount', description: 'Description' };

interface InvoiceFormModalProps {
  /** Omit to raise a new invoice; pass a DRAFT or REJECTED invoice to edit or revise it. */
  invoice?: InvoiceDto;
  onClose: () => void;
}

/**
 * How much of an assignment this form may spend. A draft already holds its own amount, so it can
 * be raised by the remaining cost; a rejected invoice gave its amount back, so only the remaining
 * cost is available. This is a convenience check: the server has the final say.
 */
export function availableCost(assignment: AssignmentDto, invoice?: InvoiceDto): number {
  return roundMoney(assignment.remainingCost + (invoice?.status === 'DRAFT' ? invoice.amount : 0));
}

/** One form for three jobs: raise an invoice, edit a draft, or revise a rejected invoice. */
export function InvoiceFormModal({ invoice, onClose }: InvoiceFormModalProps) {
  const formId = useId();
  const toast = useToast();
  const editing = invoice !== undefined;
  const revising = invoice?.status === 'REJECTED';
  const create = useCreateInvoice();
  const update = useUpdateInvoice(invoice?.id ?? '');
  const assignmentsQuery = useMyActiveAssignments();
  const { byId } = useProjectLookup();
  const assignments = assignmentsQuery.data?.data ?? [];

  // `base` is the invoice the form was opened on; a conflict swaps in the latest server copy.
  const [base, setBase] = useState(invoice);
  const [assignmentId, setAssignmentId] = useState(invoice?.assignmentId ?? '');
  const [amount, setAmount] = useState(invoice ? String(invoice.amount) : '');
  const [description, setDescription] = useState(invoice?.description ?? '');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<InvoiceDto | null>(null);
  const pending = create.isPending || update.isPending;

  const assignment = assignments.find((candidate) => candidate.id === assignmentId);
  const available = assignment ? availableCost(assignment, base) : undefined;
  const assignmentText = (candidate: AssignmentDto) =>
    `${projectLabel(byId.get(candidate.projectId))}: ${candidate.scope} (${formatCurrency(candidate.remainingCost)} left)`;

  const loadLatest = () => {
    if (!conflict) return;
    setBase(conflict);
    setAmount(String(conflict.amount));
    setDescription(conflict.description);
    setConflict(null);
    setErrors({});
  };

  const handleError = (error: unknown) => {
    const latest = conflictCurrent<InvoiceDto>(error);
    if (latest) {
      setConflict(latest);
      return;
    }
    setServerError(
      apiErrorMessage(error, {
        EXCEEDS_AGREED_COST: (e) => {
          const agreed = detailNumber(e, 'agreedCost');
          const already = detailNumber(e, 'alreadyInvoiced');
          return agreed !== undefined && already !== undefined
            ? `Only ${formatCurrency(roundMoney(Math.max(0, agreed - already)))} of the agreed cost is left. Lower the amount and try again.`
            : 'This invoice would exceed the agreed cost of the assignment.';
        },
        ASSIGNMENT_CLOSED: 'This assignment is closed, so invoices can no longer be raised on it.',
        INVOICE_LOCKED:
          'This invoice can no longer be edited because it has already been submitted or processed.',
      }),
    );
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setServerError(null);

    const parsedAmount = numberOrUndefined(amount);
    const result = base
      ? validateInput(
          updateInvoiceSchema,
          { version: base.version, amount: parsedAmount, description },
          LABELS,
        )
      : validateInput(
          createInvoiceSchema,
          { assignmentId: assignmentId || undefined, amount: parsedAmount, description },
          LABELS,
        );
    const fieldErrors: FieldErrors = result.ok ? {} : { ...result.errors };
    if (
      !fieldErrors.amount &&
      parsedAmount !== undefined &&
      available !== undefined &&
      roundMoney(parsedAmount) > available
    ) {
      fieldErrors.amount = `Amount is more than the ${formatCurrency(available)} left on this assignment`;
    }
    if (!result.ok || Object.keys(fieldErrors).length > 0) {
      setErrors(fieldErrors);
      return;
    }
    setErrors({});

    // The schema output (amount already rounded to 2 places) is what gets sent. Only the update
    // shape carries a version, which tells the two apart.
    const data = result.data;
    if ('version' in data) {
      update.mutate(data, {
        onSuccess: (saved) => {
          toast.success(
            revising ? `${saved.number} revised` : `${saved.number} updated`,
            revising ? 'It is a draft again. Submit it when you are ready.' : undefined,
          );
          onClose();
        },
        onError: handleError,
      });
    } else {
      create.mutate(data, {
        onSuccess: (saved) => {
          toast.success(`${saved.number} saved as a draft`, 'Submit it when you are ready.');
          onClose();
        },
        onError: handleError,
      });
    }
  };

  return (
    <Modal
      open
      onClose={pending ? () => undefined : onClose}
      title={revising ? 'Revise invoice' : editing ? 'Edit invoice' : 'New invoice'}
      description={
        revising
          ? 'Saving turns this back into a draft that you can submit again.'
          : editing
            ? `Editing ${invoice.number}.`
            : 'Raise an invoice against one of your active assignments. It starts as a draft.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            {revising ? 'Save revision' : editing ? 'Save changes' : 'Create draft'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} noValidate className="space-y-4">
        {conflict && (
          <InlineAlert
            tone="warning"
            title="This invoice changed while you were editing"
            action={
              <Button size="sm" variant="secondary" onClick={loadLatest}>
                Load latest values
              </Button>
            }
          >
            Your edits have not been saved. Load the latest values and apply them again.
          </InlineAlert>
        )}
        {serverError && <InlineAlert>{serverError}</InlineAlert>}

        {editing ? (
          <div>
            <p className="text-sm font-medium text-ink">Assignment</p>
            <p className="mt-1 text-sm text-ink-muted">
              {assignment ? assignmentText(assignment) : projectLabel(byId.get(invoice.projectId))}
            </p>
          </div>
        ) : (
          <Field label="Assignment" required error={errors.assignmentId}>
            <Select
              value={assignmentId}
              onChange={(e) => setAssignmentId(e.target.value)}
              disabled={assignmentsQuery.isLoading}
            >
              <option value="">
                {assignmentsQuery.isLoading ? 'Loading assignments…' : 'Select an assignment'}
              </option>
              {assignments.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {assignmentText(candidate)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {!editing && !assignmentsQuery.isLoading && assignments.length === 0 && (
          <InlineAlert tone="info">
            You have no active assignments, so there is nothing to invoice yet.
          </InlineAlert>
        )}

        <Field
          label="Amount"
          required
          error={errors.amount}
          hint={
            available !== undefined
              ? `Remaining on this assignment: ${formatCurrency(available)}`
              : 'Amounts are rounded to 2 decimal places.'
          }
        >
          <Input
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </Field>
        <Field label="Description" required error={errors.description}>
          <Textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Stage 2 wiring, floors 1 to 4"
          />
        </Field>
      </form>
    </Modal>
  );
}
