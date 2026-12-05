import { useState, type FormEvent } from 'react';
import { createUserSchema, type RoleDto } from '@site/shared';
import { ApiError } from '@/lib/api';
import { Button, Field, Input, Modal, Select, useToast } from '@/components/ui';
import { useCreateUser } from '../api';
import { apiFieldErrors, errorMessage, validateForm, type FieldErrors } from '../form-utils';
import { FormError } from './FormError';
import { PasswordField } from './PasswordField';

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
  const [values, setValues] = useState({ name: '', email: '', password: '', roleId: '' });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');

  const update = (field: keyof typeof values) => (value: string) =>
    setValues((current) => ({ ...current, [field]: value }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    const result = validateForm(createUserSchema, values);
    if (result.errors) {
      // An unselected role would otherwise read "Invalid id", which means nothing to a person.
      if (!values.roleId) result.errors.roleId = 'Choose a role';
      setErrors(result.errors);
      return;
    }
    setErrors({});
    create.mutate(result.data, {
      onSuccess: (user) => {
        toast.success(`Created ${user.name}`, 'They can now sign in with the password you set.');
        onClose();
      },
      onError: (error) => {
        const code = error instanceof ApiError ? error.code : '';
        const fromServer = apiFieldErrors(error);
        if (code === 'EMAIL_TAKEN') {
          setErrors({ email: 'A user with this email already exists.' });
        } else if (code === 'INVALID_ROLE') {
          setErrors({ roleId: 'That role is no longer available. Pick another one.' });
        } else if (Object.keys(fromServer).length > 0) {
          setErrors(fromServer);
        } else {
          setFormError(errorMessage(error));
        }
      },
    });
  };

  return (
    <Modal
      open
      onClose={create.isPending ? () => undefined : onClose}
      title="New user"
      description="They can sign in right away with the password you set."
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
        {formError && <FormError message={formError} />}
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
        <PasswordField
          value={values.password}
          onChange={update('password')}
          error={errors.password}
          required
        />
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
      </form>
    </Modal>
  );
}
