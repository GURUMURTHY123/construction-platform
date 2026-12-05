import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { createExpenseSchema } from '@site/shared';
import { Button, Field, Input, Select, Textarea, useToast } from '@/components/ui';
import { InlineAlert } from '@/features/contractors/components/InlineAlert';
import { apiErrorMessage } from '@/features/contractors/lib/errors';
import {
  numberOrUndefined,
  textOrUndefined,
  validateInput,
  type FieldErrors,
} from '@/features/contractors/lib/validation';
import { formatCurrency } from '@/lib/format';
import { useCreateExpense } from '../api';
import { CATEGORY_LABEL } from '../budget-data';

// Material and subcontractor costs are recorded by the system (issued materials, paid invoices).
const MANUAL_CATEGORIES = ['LABOUR', 'EQUIPMENT', 'OTHER'] as const;
type ManualCategory = (typeof MANUAL_CATEGORIES)[number];

const LABELS = {
  category: 'Category',
  amount: 'Amount',
  description: 'Description',
  incurredAt: 'Date',
};

interface ExpenseFormProps {
  projectId: string;
  onDone: () => void;
}

/** Inline form (not a dialog, so it also works inside the drawer) for a manually entered expense. */
export function ExpenseForm({ projectId, onDone }: ExpenseFormProps) {
  const formId = useId();
  const toast = useToast();
  const create = useCreateExpense();
  const firstField = useRef<HTMLSelectElement>(null);
  const [category, setCategory] = useState<ManualCategory>('LABOUR');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [incurredAt, setIncurredAt] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);

  // The form appears when the user clicks "Add expense", so move focus into it.
  useEffect(() => firstField.current?.focus(), []);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setServerError(null);
    const result = validateInput(
      createExpenseSchema,
      {
        projectId,
        category,
        amount: numberOrUndefined(amount),
        description,
        incurredAt: textOrUndefined(incurredAt),
      },
      LABELS,
    );
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});

    create.mutate(result.data, {
      onSuccess: (expense) => {
        toast.success('Expense added', `${formatCurrency(expense.amount)} recorded.`);
        onDone();
      },
      onError: (error) =>
        setServerError(
          apiErrorMessage(error, {
            PROJECT_CLOSED: 'Expenses cannot be added to a cancelled project.',
          }),
        ),
    });
  };

  return (
    <form
      id={formId}
      onSubmit={onSubmit}
      noValidate
      aria-label="Add expense"
      className="space-y-4 rounded-control border bg-surface-sunken p-4"
    >
      {serverError && <InlineAlert>{serverError}</InlineAlert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Category" required error={errors.category}>
          <Select
            ref={firstField}
            value={category}
            onChange={(e) => setCategory(e.target.value as ManualCategory)}
          >
            {MANUAL_CATEGORIES.map((value) => (
              <option key={value} value={value}>
                {CATEGORY_LABEL[value]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Amount" required error={errors.amount}>
          <Input
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </Field>
      </div>
      <Field label="Description" required error={errors.description}>
        <Textarea
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Crane hire, week 12"
        />
      </Field>
      <Field label="Date" error={errors.incurredAt} hint="Leave empty to use today.">
        <Input type="date" value={incurredAt} onChange={(e) => setIncurredAt(e.target.value)} />
      </Field>
      <p className="text-sm text-ink-muted">
        Material and subcontractor costs are recorded automatically from issued materials and paid
        invoices.
      </p>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onDone} disabled={create.isPending}>
          Cancel
        </Button>
        <Button type="submit" loading={create.isPending}>
          Save expense
        </Button>
      </div>
    </form>
  );
}
