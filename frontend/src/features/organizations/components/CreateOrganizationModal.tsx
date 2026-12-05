import { useState, type FormEvent } from 'react';
import { createOrganizationSchema } from '@site/shared';
import { ApiError } from '@/lib/api';
import { Button, Field, Input, Modal, useToast } from '@/components/ui';
import { FormError } from '@/features/users/components/FormError';
import { PasswordField } from '@/features/users/components/PasswordField';
import {
  apiFieldErrors,
  errorMessage,
  validateForm,
  type FieldErrors,
} from '@/features/users/form-utils';
import { useCreateOrganization } from '../api';
import { slugify } from '../slug';

interface CreateOrganizationModalProps {
  open: boolean;
  onClose: () => void;
}

const FORM_ID = 'create-organization-form';

/** Mounts the dialog only while open, so every opening starts with an empty form. */
export function CreateOrganizationModal({ open, onClose }: CreateOrganizationModalProps) {
  return open ? <CreateOrganizationDialog onClose={onClose} /> : null;
}

function CreateOrganizationDialog({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const create = useCreateOrganization();
  const [values, setValues] = useState({
    name: '',
    slug: '',
    adminName: '',
    adminEmail: '',
    adminPassword: '',
  });
  // Once the person edits the slug by hand we stop overwriting it with suggestions.
  const [slugEdited, setSlugEdited] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');

  const set = (field: keyof typeof values, value: string) =>
    setValues((current) => ({ ...current, [field]: value }));

  const changeName = (name: string) =>
    setValues((current) => ({
      ...current,
      name,
      slug: slugEdited ? current.slug : slugify(name),
    }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    const result = validateForm(createOrganizationSchema, values);
    if (result.errors) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    create.mutate(result.data, {
      onSuccess: (organization) => {
        toast.success(
          `Created ${organization.name}`,
          `${values.adminName.trim()} can now sign in as its administrator.`,
        );
        onClose();
      },
      onError: (error) => {
        const code = error instanceof ApiError ? error.code : '';
        const fromServer = apiFieldErrors(error);
        if (code === 'SLUG_TAKEN') {
          setErrors({ slug: 'That slug is already used by another organization.' });
        } else if (code === 'EMAIL_TAKEN') {
          setErrors({ adminEmail: 'A user with this email already exists.' });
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
      title="New organization"
      description="Creates the organization with its standard roles and a first administrator."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={create.isPending}>
            Cancel
          </Button>
          <Button type="submit" form={FORM_ID} loading={create.isPending}>
            Create organization
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && <FormError message={formError} />}
        <Field label="Organization name" error={errors.name} required>
          <Input
            value={values.name}
            onChange={(event) => changeName(event.target.value)}
            autoComplete="off"
            data-autofocus
          />
        </Field>
        <Field
          label="Slug"
          error={errors.slug}
          hint="A short unique name: lowercase letters, numbers and single hyphens."
          required
        >
          <Input
            value={values.slug}
            onChange={(event) => {
              setSlugEdited(true);
              set('slug', event.target.value);
            }}
            autoComplete="off"
            spellCheck={false}
          />
        </Field>

        <fieldset className="flex flex-col gap-4 rounded-control border p-4">
          <legend className="px-1 text-sm font-semibold text-ink">First administrator</legend>
          <Field label="Admin name" error={errors.adminName} required>
            <Input
              value={values.adminName}
              onChange={(event) => set('adminName', event.target.value)}
              autoComplete="off"
            />
          </Field>
          <Field label="Admin email" error={errors.adminEmail} required>
            <Input
              type="email"
              value={values.adminEmail}
              onChange={(event) => set('adminEmail', event.target.value)}
              autoComplete="off"
            />
          </Field>
          <PasswordField
            label="Admin password"
            value={values.adminPassword}
            onChange={(value) => set('adminPassword', value)}
            error={errors.adminPassword}
            required
          />
        </fieldset>
      </form>
    </Modal>
  );
}
