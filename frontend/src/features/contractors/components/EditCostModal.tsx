import { useId, useState, type FormEvent } from 'react';
import { updateAssignmentSchema } from '@site/shared';
import type { AssignmentDto } from '@site/shared';
import { Button, Field, Input, Modal, useToast } from '@/components/ui';
import { formatCurrency } from '@/lib/format';
import { useUpdateAssignment } from '../api';
import { apiErrorMessage, detailNumber } from '../lib/errors';
import { numberOrUndefined, validateInput, type FieldErrors } from '../lib/validation';
import { InlineAlert } from './InlineAlert';

interface EditCostModalProps {
  assignment: AssignmentDto;
  onClose: () => void;
}

/** Changes an assignment's agreed cost. The API refuses a cost below what is already invoiced. */
export function EditCostModal({ assignment, onClose }: EditCostModalProps) {
  const formId = useId();
  const toast = useToast();
  const update = useUpdateAssignment();
  const [cost, setCost] = useState(String(assignment.agreedCost));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setServerError(null);
    const result = validateInput(
      updateAssignmentSchema,
      { agreedCost: numberOrUndefined(cost) },
      { agreedCost: 'Agreed cost' },
    );
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});

    update.mutate(
      { id: assignment.id, agreedCost: result.data.agreedCost },
      {
        onSuccess: () => {
          toast.success('Agreed cost updated');
          onClose();
        },
        onError: (error) =>
          setServerError(
            apiErrorMessage(error, {
              BELOW_INVOICED: (e) => {
                const invoiced = detailNumber(e, 'invoiced') ?? assignment.invoicedAmount;
                return `The agreed cost cannot be lower than the ${formatCurrency(invoiced)} already invoiced.`;
              },
              ASSIGNMENT_CLOSED: 'This assignment is closed, so its cost can no longer change.',
            }),
          ),
      },
    );
  };

  return (
    <Modal
      open
      onClose={update.isPending ? () => undefined : onClose}
      title="Edit agreed cost"
      description={assignment.scope}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={update.isPending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={update.isPending}>
            Save
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} noValidate className="space-y-4">
        {serverError && <InlineAlert>{serverError}</InlineAlert>}
        <Field
          label="Agreed cost"
          required
          error={errors.agreedCost}
          hint={`Already invoiced: ${formatCurrency(assignment.invoicedAmount)}`}
        >
          <Input
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={cost}
            onChange={(e) => setCost(e.target.value)}
          />
        </Field>
      </form>
    </Modal>
  );
}
