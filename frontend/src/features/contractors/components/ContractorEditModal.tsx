import { useId, useState, type FormEvent } from 'react';
import { CONTRACTOR_STATUSES, updateContractorSchema } from '@site/shared';
import type { ContractorDto, ContractorStatus, UpdateContractorInput } from '@site/shared';
import { Button, Field, Input, Modal, Select, useToast } from '@/components/ui';
import { useUpdateContractor } from '../api';
import { apiErrorMessage, conflictCurrent } from '../lib/errors';
import { validateInput, type FieldErrors } from '../lib/validation';
import { COMMON_TRADES } from '../trades';
import { InlineAlert } from './InlineAlert';

const LABELS = {
  name: 'Name',
  company: 'Company',
  trade: 'Trade',
  phone: 'Phone',
  status: 'Status',
};

function toForm(contractor: ContractorDto) {
  return {
    name: contractor.name,
    company: contractor.company,
    trade: contractor.trade,
    phone: contractor.phone,
    status: contractor.status as ContractorStatus,
  };
}

interface ContractorEditModalProps {
  contractor: ContractorDto;
  onClose: () => void;
}

/**
 * Edit dialog. Only fields that changed are sent, together with the `version` the form was based
 * on; if someone else saved first the API answers 409 and we offer to load their version.
 */
export function ContractorEditModal({ contractor, onClose }: ContractorEditModalProps) {
  const formId = useId();
  const toast = useToast();
  const update = useUpdateContractor(contractor.id);
  // `base` is the record the form is compared against; a conflict replaces it with the latest copy.
  const [base, setBase] = useState(contractor);
  const [values, setValues] = useState(() => toForm(contractor));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<ContractorDto | null>(null);

  const set = <K extends keyof typeof values>(key: K, value: (typeof values)[K]) =>
    setValues((current) => ({ ...current, [key]: value }));

  const loadLatest = () => {
    if (!conflict) return;
    setBase(conflict);
    setValues(toForm(conflict));
    setConflict(null);
    setErrors({});
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setServerError(null);

    const original = toForm(base);
    const changes: Partial<ReturnType<typeof toForm>> = {};
    for (const key of Object.keys(original) as Array<keyof typeof original>) {
      const next = values[key].trim();
      if (next !== original[key]) (changes as Record<string, string>)[key] = next;
    }
    if (Object.keys(changes).length === 0) {
      setServerError('You have not changed anything yet.');
      return;
    }

    const result = validateInput(
      updateContractorSchema,
      { version: base.version, ...changes },
      LABELS,
    );
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});

    const input: UpdateContractorInput = result.data;
    update.mutate(input, {
      onSuccess: (saved) => {
        toast.success('Contractor updated', `${saved.name} was saved.`);
        onClose();
      },
      onError: (error) => {
        const latest = conflictCurrent<ContractorDto>(error);
        if (latest) setConflict(latest);
        else setServerError(apiErrorMessage(error));
      },
    });
  };

  const deactivating = base.status === 'ACTIVE' && values.status === 'INACTIVE';

  return (
    <Modal
      open
      onClose={update.isPending ? () => undefined : onClose}
      title="Edit contractor"
      description={`Email (${contractor.email}) cannot be changed because it is their login.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={update.isPending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={update.isPending}>
            Save changes
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
        {conflict && (
          <InlineAlert
            tone="warning"
            title="Someone else changed this contractor"
            className="sm:col-span-2"
            action={
              <Button size="sm" variant="secondary" onClick={loadLatest}>
                Load latest values
              </Button>
            }
          >
            Your edits have not been saved. Load the latest values, then apply your changes again.
          </InlineAlert>
        )}
        {serverError && <InlineAlert className="sm:col-span-2">{serverError}</InlineAlert>}
        <Field label="Name" required error={errors.name}>
          <Input value={values.name} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <Field label="Company" required error={errors.company}>
          <Input value={values.company} onChange={(e) => set('company', e.target.value)} />
        </Field>
        <Field label="Trade" required error={errors.trade}>
          <Input
            list={`${formId}-trades`}
            value={values.trade}
            onChange={(e) => set('trade', e.target.value)}
          />
          <datalist id={`${formId}-trades`}>
            {COMMON_TRADES.map((trade) => (
              <option key={trade} value={trade} />
            ))}
          </datalist>
        </Field>
        <Field label="Phone" required error={errors.phone}>
          <Input type="tel" value={values.phone} onChange={(e) => set('phone', e.target.value)} />
        </Field>
        <Field label="Status" error={errors.status} className="sm:col-span-2">
          <Select
            value={values.status}
            onChange={(e) => set('status', e.target.value as ContractorStatus)}
          >
            {CONTRACTOR_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status === 'ACTIVE' ? 'Active' : 'Inactive'}
              </option>
            ))}
          </Select>
        </Field>
        {deactivating && (
          <InlineAlert tone="warning" className="sm:col-span-2">
            Deactivating also disables this contractor&apos;s login
            {base.hasLogin ? '' : ' (they do not have one yet)'}. They cannot sign in or receive new
            work until you reactivate them. Existing assignments and invoices are kept.
          </InlineAlert>
        )}
      </form>
    </Modal>
  );
}
