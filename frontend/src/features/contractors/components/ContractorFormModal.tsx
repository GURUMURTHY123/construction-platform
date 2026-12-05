import { useId, useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { createContractorSchema } from '@site/shared';
import { Button, Checkbox, Field, IconButton, Input, Modal, useToast } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { apiErrorMessage } from '../lib/errors';
import { validateInput, type FieldErrors } from '../lib/validation';
import { useCreateContractor } from '../api';
import { COMMON_TRADES } from '../trades';
import { InlineAlert } from './InlineAlert';

const LABELS = {
  name: 'Name',
  company: 'Company',
  trade: 'Trade',
  email: 'Email',
  phone: 'Phone',
  loginPassword: 'Password',
};

const EMPTY = {
  name: '',
  company: '',
  trade: '',
  email: '',
  phone: '',
  createLogin: false,
  password: '',
};

interface ContractorFormModalProps {
  open: boolean;
  onClose: () => void;
  /** Called with the new contractor's id after a successful save (the page opens its detail). */
  onCreated: (contractorId: string) => void;
}

/** "New contractor" dialog. The optional login lets the contractor sign in to see their own work. */
export function ContractorFormModal({ open, onClose, onCreated }: ContractorFormModalProps) {
  const formId = useId();
  const toast = useToast();
  const create = useCreateContractor();
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const set = <K extends keyof typeof EMPTY>(key: K, value: (typeof EMPTY)[K]) =>
    setValues((current) => ({ ...current, [key]: value }));

  const close = () => {
    if (create.isPending) return;
    setValues(EMPTY);
    setErrors({});
    setServerError(null);
    setShowPassword(false);
    onClose();
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setServerError(null);

    // The same schema the API uses, so a form that passes here is accepted by the server.
    const result = validateInput(
      createContractorSchema,
      {
        name: values.name,
        company: values.company,
        trade: values.trade,
        email: values.email,
        phone: values.phone,
        loginPassword: values.createLogin ? values.password : undefined,
      },
      LABELS,
    );
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});

    create.mutate(
      {
        name: result.data.name,
        company: result.data.company,
        trade: result.data.trade,
        email: result.data.email,
        phone: result.data.phone,
        loginPassword: result.data.loginPassword,
      },
      {
        onSuccess: (contractor) => {
          toast.success(
            'Contractor added',
            result.data.loginPassword
              ? `${contractor.name} can now sign in with ${contractor.email}.`
              : `${contractor.name} was added without a login.`,
          );
          setValues(EMPTY);
          onClose();
          onCreated(contractor.id);
        },
        onError: (error) => {
          const message = apiErrorMessage(error, {
            CONTRACTOR_EMAIL_TAKEN: 'A contractor with this email already exists.',
            EMAIL_TAKEN: 'A user with this email already exists, so a login cannot be created.',
          });
          // Email clashes belong next to the email field; everything else goes in the banner.
          const code = error instanceof ApiError ? error.code : undefined;
          if (code === 'CONTRACTOR_EMAIL_TAKEN' || code === 'EMAIL_TAKEN') {
            setErrors({ email: message });
          } else {
            setServerError(message);
          }
        },
      },
    );
  };

  const optionsId = `${formId}-trades`;

  return (
    <Modal
      open={open}
      onClose={close}
      title="New contractor"
      description="Add a company or individual you assign work to."
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={create.isPending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={create.isPending}>
            Add contractor
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
        {serverError && <InlineAlert className="sm:col-span-2">{serverError}</InlineAlert>}
        <Field label="Name" required error={errors.name}>
          <Input
            value={values.name}
            onChange={(e) => set('name', e.target.value)}
            autoComplete="off"
            placeholder="Ravi Kumar"
          />
        </Field>
        <Field label="Company" required error={errors.company}>
          <Input
            value={values.company}
            onChange={(e) => set('company', e.target.value)}
            autoComplete="off"
            placeholder="Kumar Electricals"
          />
        </Field>
        <Field
          label="Trade"
          required
          error={errors.trade}
          hint="Pick a suggestion or type your own."
        >
          <Input
            list={optionsId}
            value={values.trade}
            onChange={(e) => set('trade', e.target.value)}
            autoComplete="off"
            placeholder="Electrical"
          />
          <datalist id={optionsId}>
            {COMMON_TRADES.map((trade) => (
              <option key={trade} value={trade} />
            ))}
          </datalist>
        </Field>
        <Field label="Phone" required error={errors.phone}>
          <Input
            type="tel"
            value={values.phone}
            onChange={(e) => set('phone', e.target.value)}
            autoComplete="off"
            placeholder="+91 98765 43210"
          />
        </Field>
        <Field label="Email" required error={errors.email} className="sm:col-span-2">
          <Input
            type="email"
            value={values.email}
            onChange={(e) => set('email', e.target.value)}
            autoComplete="off"
            placeholder="ravi@kumar-electricals.example"
          />
        </Field>

        <div className="rounded-control border bg-surface-sunken p-3 sm:col-span-2">
          <Checkbox
            label="Create a login for this contractor"
            checked={values.createLogin}
            onChange={(e) => set('createLogin', e.target.checked)}
          />
          <p className="ml-6.5 text-sm text-ink-muted">
            They sign in with their email and see only their own assignments, progress and invoices.
          </p>
          {values.createLogin && (
            <Field
              label="Password"
              required
              error={errors.loginPassword}
              hint="At least 8 characters with a letter and a number."
              className="mt-3"
            >
              <Input
                type={showPassword ? 'text' : 'password'}
                value={values.password}
                onChange={(e) => set('password', e.target.value)}
                autoComplete="new-password"
                trailing={
                  <IconButton
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    icon={showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    onClick={() => setShowPassword((shown) => !shown)}
                  />
                }
              />
            </Field>
          )}
        </div>
      </form>
    </Modal>
  );
}
