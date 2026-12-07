import { useId, useState, type FormEvent } from 'react';
import { createContractorSchema } from '@site/shared';
import { Alert, Button, Checkbox, Field, Input, Modal, useToast } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { apiErrorMessage } from '@/lib/api-errors';
import { validateInput, type FieldErrors } from '@/lib/forms';
import { LoginChoice, type LoginMode } from '@/components/forms/LoginChoice';
import { SetupLinkDialog } from '@/components/forms/SetupLinkDialog';
import { useCreateContractor } from '../api';
import { COMMON_TRADES } from '../trades';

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
  const [loginMode, setLoginMode] = useState<LoginMode>('link');
  // Without a password the API returns a setup link, shown before the dialog closes.
  const [created, setCreated] = useState<{ id: string; name: string; token: string } | null>(null);

  const set = <K extends keyof typeof EMPTY>(key: K, value: (typeof EMPTY)[K]) =>
    setValues((current) => ({ ...current, [key]: value }));

  const close = () => {
    if (create.isPending) return;
    setValues(EMPTY);
    setErrors({});
    setServerError(null);
    setLoginMode('link');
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
        createLogin: values.createLogin || undefined,
        loginPassword: values.createLogin && loginMode === 'password' ? values.password : undefined,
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
        createLogin: result.data.createLogin,
        loginPassword: result.data.loginPassword,
      },
      {
        onSuccess: (contractor) => {
          if (contractor.setupToken) {
            setCreated({ id: contractor.id, name: contractor.name, token: contractor.setupToken });
            return;
          }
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

  if (created) {
    return (
      <SetupLinkDialog
        token={created.token}
        name={created.name}
        onClose={() => {
          const id = created.id;
          setCreated(null);
          setValues(EMPTY);
          setLoginMode('link');
          onClose();
          onCreated(id);
        }}
      />
    );
  }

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
        {serverError && <Alert className="sm:col-span-2">{serverError}</Alert>}
        <Field label="Name" required error={errors.name}>
          <Input
            value={values.name}
            onChange={(e) => set('name', e.target.value)}
            autoComplete="off"
            placeholder="Ravi Kumar"
          />
        </Field>
        <Field label="Company" error={errors.company} hint="Leave empty for your own in-house crew">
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
            <div className="mt-3">
              <LoginChoice
                mode={loginMode}
                onModeChange={setLoginMode}
                password={values.password}
                onPasswordChange={(value) => set('password', value)}
                passwordError={errors.loginPassword}
              />
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
}
