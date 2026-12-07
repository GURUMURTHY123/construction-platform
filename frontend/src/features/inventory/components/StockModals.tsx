import { useId, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { adjustStockSchema, receiveStockSchema, type MaterialDto } from '@site/shared';
import { Alert, Button, Field, Input, Modal, useToast } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { formatNumber } from '@/lib/format';
import { qk } from '@/lib/query-keys';
import { issuesToErrors } from '../form-utils';
import { UNIT_LABELS } from '../labels';
import { apiErrorMessage, apiFieldErrors, detailsOf, type FieldErrors } from '@/lib/api-errors';
import { numberOrUndefined, useFocusFirstInvalid } from '@/lib/forms';

interface StockModalProps {
  material: MaterialDto;
  onClose: () => void;
}

/** Shared by both dialogs: what is on the shelf right now, so the user can sanity-check the number. */
function StockSummary({ material }: { material: MaterialDto }) {
  return (
    <dl className="grid grid-cols-3 gap-3 rounded-control bg-surface-sunken px-3 py-2.5 text-sm sm:col-span-2">
      {[
        { label: 'On hand', value: material.onHand },
        { label: 'Reserved', value: material.reserved },
        { label: 'Available', value: material.available },
      ].map(({ label, value }) => (
        <div key={label}>
          <dt className="text-xs text-ink-muted">{label}</dt>
          <dd className="font-semibold text-ink tabular-nums">{formatNumber(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ReceiveStockModal({ material, onClose }: StockModalProps) {
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const toast = useToast();
  const queryClient = useQueryClient();
  const [quantity, setQuantity] = useState('');
  const [reference, setReference] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  useFocusFirstInvalid(formRef, errors);

  const receive = useMutation({
    mutationFn: (body: unknown) => api.post<MaterialDto>(`/materials/${material.id}/receive`, body),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: qk.materials.all });
      toast.success(
        'Delivery recorded',
        `${updated.name} now has ${formatNumber(updated.onHand)} on hand.`,
      );
      onClose();
    },
    onError: (error) => {
      const fields = error instanceof ApiError ? apiFieldErrors(error) : {};
      if (Object.keys(fields).length > 0) setErrors(fields);
      else
        setFormError(
          apiErrorMessage(error, {}, 'The delivery could not be recorded. Please try again.'),
        );
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (receive.isPending) return;
    setFormError(null);
    const parsed = receiveStockSchema.safeParse({
      quantity: numberOrUndefined(quantity),
      reference,
    });
    if (!parsed.success) {
      setErrors(
        issuesToErrors(parsed.error.issues, {
          quantity: 'Enter a whole number of at least 1. Use a smaller unit for fractions.',
          reference: 'Reference can be at most 120 characters',
        }),
      );
      return;
    }
    setErrors({});
    receive.mutate(parsed.data);
  };

  return (
    <Modal
      open
      size="sm"
      onClose={receive.isPending ? () => undefined : onClose}
      title="Receive delivery"
      description={`${material.name} (${material.sku})`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={receive.isPending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={receive.isPending}>
            Record delivery
          </Button>
        </>
      }
    >
      <form id={formId} ref={formRef} onSubmit={submit} noValidate className="grid gap-4">
        {formError && <Alert>{formError}</Alert>}
        <StockSummary material={material} />
        <Field
          label={`Quantity received (${UNIT_LABELS[material.unit].toLowerCase()})`}
          required
          error={errors.quantity}
          hint="Whole numbers only. Use a smaller unit for fractions."
        >
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
          />
        </Field>
        <Field
          label="Reference"
          error={errors.reference}
          hint="Delivery note or PO number, if you have one."
        >
          <Input
            value={reference}
            onChange={(event) => setReference(event.target.value)}
            maxLength={120}
          />
        </Field>
      </form>
    </Modal>
  );
}

export function AdjustStockModal({ material, onClose }: StockModalProps) {
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const toast = useToast();
  const queryClient = useQueryClient();
  const [delta, setDelta] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  useFocusFirstInvalid(formRef, errors);

  const adjust = useMutation({
    mutationFn: (body: unknown) => api.post<MaterialDto>(`/materials/${material.id}/adjust`, body),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: qk.materials.all });
      toast.success(
        'Stock adjusted',
        `${updated.name} now has ${formatNumber(updated.onHand)} on hand.`,
      );
      onClose();
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'STOCK_BELOW_RESERVED') {
        // Reservations may have changed since the table loaded, so prefer the server's number.
        const reserved = Number(detailsOf(error).reserved ?? material.reserved);
        setErrors({
          delta: `Stock cannot drop below what is already reserved (${formatNumber(reserved)} reserved)`,
        });
        void queryClient.invalidateQueries({ queryKey: qk.materials.all });
        return;
      }
      const fields = error instanceof ApiError ? apiFieldErrors(error) : {};
      if (Object.keys(fields).length > 0) setErrors(fields);
      else
        setFormError(
          apiErrorMessage(error, {}, 'The adjustment could not be saved. Please try again.'),
        );
    },
  });

  const change = numberOrUndefined(delta);
  const preview =
    change !== undefined && Number.isInteger(change) && change !== 0
      ? material.onHand + change
      : null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (adjust.isPending) return;
    setFormError(null);
    const parsed = adjustStockSchema.safeParse({ delta: change, reason });
    if (!parsed.success) {
      setErrors(
        issuesToErrors(parsed.error.issues, {
          delta: 'Enter a whole number other than 0, such as 5 or -3',
          reason: 'Give a reason of 3 to 200 characters so the ledger explains the change',
        }),
      );
      return;
    }
    setErrors({});
    adjust.mutate(parsed.data);
  };

  return (
    <Modal
      open
      size="sm"
      onClose={adjust.isPending ? () => undefined : onClose}
      title="Adjust stock"
      description={`${material.name} (${material.sku})`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={adjust.isPending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={adjust.isPending}>
            Save adjustment
          </Button>
        </>
      }
    >
      <form id={formId} ref={formRef} onSubmit={submit} noValidate className="grid gap-4">
        {formError && <Alert>{formError}</Alert>}
        <StockSummary material={material} />
        <Field
          label="Change in stock"
          required
          error={errors.delta}
          hint="Use a minus sign to remove units, for example -3 for damaged goods."
        >
          <Input
            type="number"
            inputMode="numeric"
            step={1}
            value={delta}
            onChange={(event) => setDelta(event.target.value)}
          />
        </Field>
        {preview !== null && (
          <p className="-mt-2 text-sm text-ink-muted" aria-live="polite">
            On hand will become{' '}
            <strong className="font-semibold text-ink tabular-nums">{formatNumber(preview)}</strong>
            {preview < material.reserved && (
              <span className="text-warning-ink">
                {' '}
                (below the {formatNumber(material.reserved)} already reserved, so this will be
                refused)
              </span>
            )}
          </p>
        )}
        <Field label="Reason" required error={errors.reason} hint="Recorded in the stock ledger.">
          <Input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={200}
          />
        </Field>
      </form>
    </Modal>
  );
}
