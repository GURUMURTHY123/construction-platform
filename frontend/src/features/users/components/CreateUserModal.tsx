import { useState, type FormEvent } from 'react';
import { contractorDetailsSchema, createUserSchema, type RoleDto } from '@site/shared';
import { ApiError } from '@/lib/api';
import { Alert, Button, Field, Input, Modal, Select, useToast } from '@/components/ui';
import { useCreateUser } from '../api';
import { LoginChoice, type LoginMode } from '@/components/forms/LoginChoice';
import { SetupLinkDialog } from '@/components/forms/SetupLinkDialog';
import { apiErrorMessage, apiFieldErrors, type FieldErrors } from '@/lib/api-errors';
import { validateInput } from '@/lib/forms';

/** Words shown in validation messages for each field. */
const FIELD_LABELS = {
  name: 'Name',
  email: 'Email',
  password: 'Password',
  roleId: 'Role',
  contractor: 'Contractor details',
};

interface CreateUserModalProps {
  open: boolean;
  onClose: () => void;
  roles: readonly RoleDto[];
}

const FORM_ID = 'create-user-form';

/** Mounts the dialog only while open, so every opening starts with an empty form. */
export function CreateUserModal({ open, ...props }: CreateUserModalProps) {
  return open ? <CreateUserDialog {...props} /> : null;
}

function CreateUserDialog({ onClose, roles }: Omit<CreateUserModalProps, 'open'>) {
  const toast = useToast();
  const create = useCreateUser();
  const [values, setValues] = useState({
    name: '',
    email: '',
    password: '',
    roleId: '',
    trade: '',
    company: '',
    phone: '',
  });
  const [loginMode, setLoginMode] = useState<LoginMode>('link');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');
  // After creating a user without a password, the dialog switches to showing their setup link.
  const [created, setCreated] = useState<{ name: string; token: string } | null>(null);
  const isContractorRole = roles.find((role) => role.id === values.roleId)?.key === 'CONTRACTOR';

  const update = (field: keyof typeof values) => (value: string) =>
    setValues((current) => ({ ...current, [field]: value }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    const input = {
      name: values.name,
      email: values.email,
      roleId: values.roleId,
      ...(loginMode === 'password' && { password: values.password }),
      // A contractor login comes with its contractor profile, so it needs the profile's details.
      ...(isContractorRole && {
        contractor: { trade: values.trade, company: values.company, phone: values.phone },
      }),
    };
    const result = validateInput(createUserSchema, input, FIELD_LABELS);
    // The contractor details are nested in the request, so they are checked on their own to put each
    // message under its own field (trade, company, phone).
    const details = isContractorRole
      ? validateInput(
          contractorDetailsSchema,
          { trade: values.trade, company: values.company, phone: values.phone },
          { trade: 'Trade', company: 'Company', phone: 'Phone' },
        )
      : null;
    if (!result.ok || (details && !details.ok)) {
      const nextErrors = {
        ...(result.ok ? {} : result.errors),
        ...(details && !details.ok ? details.errors : {}),
      };
      // An unselected role would otherwise read "Invalid id", which means nothing to a person.
      if (!values.roleId) nextErrors.roleId = 'Choose a role';
      delete nextErrors.contractor;
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    create.mutate(result.data, {
      onSuccess: (user) => {
        if (user.setupToken) {
          setCreated({ name: user.name, token: user.setupToken });
          return;
        }
        toast.success(`Created ${user.name}`, 'They can now sign in with the password you set.');
        onClose();
      },
      onError: (error) => {
        const code = error instanceof ApiError ? error.code : '';
        const fromServer = apiFieldErrors(error);
        if (code === 'EMAIL_TAKEN') {
          setErrors({ email: 'A user with this email already exists.' });
        } else if (code === 'CONTRACTOR_DETAILS_REQUIRED') {
          setErrors({ trade: 'Give the contractor a trade.' });
        } else if (code === 'INVALID_ROLE') {
          setErrors({ roleId: 'That role is no longer available. Pick another one.' });
        } else if (Object.keys(fromServer).length > 0) {
          setErrors(fromServer);
        } else {
          setFormError(apiErrorMessage(error));
        }
      },
    });
  };

  if (created) {
    return <SetupLinkDialog token={created.token} name={created.name} onClose={onClose} />;
  }

  return (
    <Modal
      open
      onClose={create.isPending ? () => undefined : onClose}
      title="New user"
      description="They sign in with their email and the password they or you choose."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={create.isPending}>
            Cancel
          </Button>
          <Button type="submit" form={FORM_ID} loading={create.isPending}>
            Create user
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && <Alert>{formError}</Alert>}
        <Field label="Full name" error={errors.name} required>
          <Input
            value={values.name}
            onChange={(event) => update('name')(event.target.value)}
            autoComplete="off"
            data-autofocus
          />
        </Field>
        <Field label="Email" error={errors.email} required>
          <Input
            type="email"
            value={values.email}
            onChange={(event) => update('email')(event.target.value)}
            autoComplete="off"
          />
        </Field>
        <Field label="Role" error={errors.roleId} required>
          <Select value={values.roleId} onChange={(event) => update('roleId')(event.target.value)}>
            <option value="">Select a role</option>
            {roles.map((role) => (
              <option key={role.id} value={role.id}>
                {role.name}
              </option>
            ))}
          </Select>
        </Field>
        {isContractorRole && (
          <div className="grid gap-4 rounded-control border border-dashed p-3 sm:grid-cols-3">
            <p className="text-xs text-ink-muted sm:col-span-3">
              A contractor profile is created with the login, so they also appear under Contractors.
            </p>
            <Field label="Trade" error={errors.trade} required>
              <Input
                value={values.trade}
                onChange={(event) => update('trade')(event.target.value)}
                placeholder="e.g. Electrical"
              />
            </Field>
            <Field label="Company" error={errors.company} hint="Leave empty for in-house">
              <Input
                value={values.company}
                onChange={(event) => update('company')(event.target.value)}
              />
            </Field>
            <Field label="Phone" error={errors.phone} required>
              <Input
                type="tel"
                value={values.phone}
                onChange={(event) => update('phone')(event.target.value)}
              />
            </Field>
          </div>
        )}
        <LoginChoice
          mode={loginMode}
          onModeChange={setLoginMode}
          password={values.password}
          onPasswordChange={update('password')}
          passwordError={errors.password}
        />
      </form>
    </Modal>
  );
}
