import { useId, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { updateMaterialSchema, type MaterialDto } from '@site/shared';
import { Alert, Button, Field, Input, Modal, useToast } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { issuesToErrors } from '../form-utils';
import { apiErrorMessage, apiFieldErrors, detailsOf, type FieldErrors } from '@/lib/api-errors';
import { numberOrUndefined, useFocusFirstInvalid } from '@/lib/forms';

const FALLBACKS: Record<string, string> = {
  name: 'Enter a name of 2 to 120 characters',
  unitCost: 'Enter the cost of one unit (0 or more)',
  reorderLevel: 'Enter a whole number, 0 or more. Use a smaller unit for fractions.',
  supplier: 'Supplier can be at most 120 characters',
};

/** The conflict response carries the newest copy of the record; check its shape before trusting it. */
function asMaterial(value: unknown): MaterialDto | null {
  if (typeof value !== 'object' || value === null) return null;
  const candidate = value as Partial<MaterialDto>;
  return typeof candidate.version === 'number' && typeof candidate.name === 'string'
    ? (candidate as MaterialDto)
    : null;
}

interface EditMaterialModalProps {
  material: MaterialDto;
  onClose: () => void;
}

export function EditMaterialModal({ material, onClose }: EditMaterialModalProps) {
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const toast = useToast();
  const queryClient = useQueryClient();

  // `base` is the copy the user started from. A conflict replaces it, which also moves the version
  // that is sent with the next save.
  const [base, setBase] = useState(material);
  const [name, setName] = useState(material.name);
  const [unitCost, setUnitCost] = useState(String(material.unitCost));
  const [reorderLevel, setReorderLevel] = useState(String(material.reorderLevel));
  const [supplier, setSupplier] = useState(material.supplier);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<MaterialDto | null>(null);

  useFocusFirstInvalid(formRef, errors);

  const loadValues = (source: MaterialDto) => {
    setName(source.name);
    setUnitCost(String(source.unitCost));
    setReorderLevel(String(source.reorderLevel));
    setSupplier(source.supplier);
  };

  const save = useMutation({
    mutationFn: (body: unknown) => api.patch<MaterialDto>(`/materials/${base.id}`, body),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: qk.materials.all });
      toast.success('Material updated', `${updated.name} was saved.`);
      onClose();
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'VERSION_CONFLICT') {
        const current = asMaterial(detailsOf(error).current);
        if (current) {
          setConflict(current);
          return;
        }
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
    if (save.isPending) return;
    setFormError(null);

    // Only send what changed: a partial update cannot overwrite someone else's edit to another field.
    const changes: Record<string, unknown> = {};
    if (name.trim() !== base.name) changes.name = name;
    if (numberOrUndefined(unitCost) !== base.unitCost)
      changes.unitCost = numberOrUndefined(unitCost);
    if (numberOrUndefined(reorderLevel) !== base.reorderLevel)
      changes.reorderLevel = numberOrUndefined(reorderLevel);
    if (supplier.trim() !== base.supplier) changes.supplier = supplier;

    if (Object.keys(changes).length === 0) {
      setErrors({});
      setFormError('Nothing has changed yet. Edit a field, then save.');
      return;
    }

    const parsed = updateMaterialSchema.safeParse({ version: base.version, ...changes });
    if (!parsed.success) {
      setErrors(issuesToErrors(parsed.error.issues, FALLBACKS));
      return;
    }
    setErrors({});
    save.mutate(parsed.data);
  };

  return (
    <Modal
      open
      onClose={save.isPending ? () => undefined : onClose}
      title="Edit material"
      description={`${base.sku} · Stock counts change through deliveries and adjustments, not here.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={save.isPending} disabled={conflict !== null}>
            Save changes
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
        {conflict && (
          <Alert
            className="sm:col-span-2"
            action={
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    loadValues(conflict);
                    setBase(conflict);
                    setConflict(null);
                  }}
                >
                  Use latest values
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    // Keep what the user typed, but save on top of the newest version.
                    setBase(conflict);
                    setConflict(null);
                  }}
                >
                  Keep my changes
                </Button>
              </>
            }
          >
            Someone else changed this material while you were editing. Choose whose values to keep.
          </Alert>
        )}
        {formError && <Alert className="sm:col-span-2">{formError}</Alert>}

        <Field label="Name" required error={errors.name} className="sm:col-span-2">
          <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} />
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
        <Field
          label="Reorder level"
          error={errors.reorderLevel}
          hint="Whole numbers only. Use a smaller unit for fractions."
        >
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            step={1}
            value={reorderLevel}
            onChange={(event) => setReorderLevel(event.target.value)}
          />
        </Field>
        <Field label="Supplier" error={errors.supplier} className="sm:col-span-2">
          <Input
            value={supplier}
            onChange={(event) => setSupplier(event.target.value)}
            maxLength={120}
          />
        </Field>
      </form>
    </Modal>
  );
}
