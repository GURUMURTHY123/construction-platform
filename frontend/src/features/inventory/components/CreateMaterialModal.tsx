import { useId, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  MATERIAL_UNITS,
  createMaterialSchema,
  type MaterialDto,
  type MaterialUnit,
} from '@site/shared';
import { Alert, Button, Field, Input, Modal, Select, useToast } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { UNIT_LABELS } from '../labels';
import { issuesToErrors } from '../form-utils';
import { apiErrorMessage, apiFieldErrors, type FieldErrors } from '@/lib/api-errors';
import { numberOrUndefined, useFocusFirstInvalid } from '@/lib/forms';

// Zod's default wording is technical, so each numeric field gets a sentence a site manager understands.
const WHOLE_NUMBER_HINT = 'Enter a whole number, 0 or more. Use a smaller unit for fractions.';
const FALLBACKS: Record<string, string> = {
  name: 'Enter a name of 2 to 120 characters',
  unit: 'Choose a unit',
  unitCost: 'Enter the cost of one unit (0 or more)',
  onHand: WHOLE_NUMBER_HINT,
  reorderLevel: WHOLE_NUMBER_HINT,
  supplier: 'Supplier can be at most 120 characters',
};

interface CreateMaterialModalProps {
  onClose: () => void;
}

export function CreateMaterialModal({ onClose }: CreateMaterialModalProps) {
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const toast = useToast();
  const queryClient = useQueryClient();

  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [unit, setUnit] = useState<MaterialUnit>('PIECE');
  const [unitCost, setUnitCost] = useState('');
  const [onHand, setOnHand] = useState('');
  const [reorderLevel, setReorderLevel] = useState('');
  const [supplier, setSupplier] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  useFocusFirstInvalid(formRef, errors);

  const create = useMutation({
    mutationFn: (body: unknown) => api.post<MaterialDto>('/materials', body),
    onSuccess: (material) => {
      void queryClient.invalidateQueries({ queryKey: qk.materials.all });
      toast.success(
        'Material added',
        `${material.name} (${material.sku}) is now in your catalogue.`,
      );
      onClose();
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'SKU_TAKEN') {
        setErrors({ sku: 'Another material already uses this SKU. Choose a different one.' });
        return;
      }
      const fields = error instanceof ApiError ? apiFieldErrors(error) : {};
      if (Object.keys(fields).length > 0) setErrors(fields);
      else
        setFormError(
          apiErrorMessage(error, {}, 'The material could not be saved. Please try again.'),
        );
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (create.isPending) return;
    setFormError(null);

    // Optional counts default to 0 when left empty, exactly like the server's schema defaults.
    const parsed = createMaterialSchema.safeParse({
      sku,
      name,
      unit,
      unitCost: numberOrUndefined(unitCost),
      onHand: numberOrUndefined(onHand) ?? 0,
      reorderLevel: numberOrUndefined(reorderLevel) ?? 0,
      supplier,
    });
    if (!parsed.success) {
      setErrors(issuesToErrors(parsed.error.issues, FALLBACKS));
      return;
    }
    setErrors({});
    create.mutate(parsed.data);
  };

  return (
    <Modal
      open
      onClose={create.isPending ? () => undefined : onClose}
      title="New material"
      description="Add an item to your catalogue. Opening stock is recorded as the first delivery."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={create.isPending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={create.isPending}>
            Add material
          </Button>
        </>
      }
    >
      <form
        id={formId}
        ref={formRef}
        onSubmit={submit}
        noValidate
        className="grid gap-4 sm:grid-cols-2"
      >
        {formError && <Alert className="sm:col-span-2">{formError}</Alert>}

        <Field label="SKU" required error={errors.sku} hint="Letters, numbers and hyphens">
          <Input
            value={sku}
            // Upper-case as the user types so what they see is exactly what will be saved.
            onChange={(event) => setSku(event.target.value.toUpperCase())}
            autoComplete="off"
            maxLength={30}
            placeholder="CEM-OPC-50"
            className="font-mono"
          />
        </Field>
        <Field label="Unit" required error={errors.unit}>
          <Select value={unit} onChange={(event) => setUnit(event.target.value as MaterialUnit)}>
            {MATERIAL_UNITS.map((value) => (
              <option key={value} value={value}>
                {UNIT_LABELS[value]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Name" required error={errors.name} className="sm:col-span-2">
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={120}
            placeholder="Portland cement 50 kg"
          />
        </Field>
        <Field label="Unit cost (INR)" required error={errors.unitCost}>
          <Input
            type="number"
            inputMode="decimal"
            min={0}
            step="0.01"
            value={unitCost}
            onChange={(event) => setUnitCost(event.target.value)}
          />
        </Field>
        <Field label="Supplier" error={errors.supplier}>
          <Input
            value={supplier}
            onChange={(event) => setSupplier(event.target.value)}
            maxLength={120}
          />
        </Field>
        <Field
          label="Opening stock"
          error={errors.onHand}
          hint="Whole numbers only. Use a smaller unit for fractions (cm instead of m)."
        >
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            value={onHand}
            onChange={(event) => setOnHand(event.target.value)}
            placeholder="0"
          />
        </Field>
        <Field
          label="Reorder level"
          error={errors.reorderLevel}
          hint="Flagged as low stock when available units fall to this number."
        >
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            value={reorderLevel}
            onChange={(event) => setReorderLevel(event.target.value)}
            placeholder="0"
          />
        </Field>
      </form>
    </Modal>
  );
}
