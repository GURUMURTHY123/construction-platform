import { useState, type FormEvent } from 'react';
import { ORGANIZATION_STATUSES, createOrganizationSchema } from '@site/shared';
import { ApiError } from '@/lib/api';
import { Alert, Button, Field, Input, Modal, Select, Textarea, useToast } from '@/components/ui';
import { PasswordField } from '@/components/forms/PasswordField';
import { useCreateOrganization } from '../api';
import { slugify } from '../slug';
import { apiErrorMessage, apiFieldErrors, type FieldErrors } from '@/lib/api-errors';
import { validateInput } from '@/lib/forms';

/** Words shown in validation messages for each field. */
const FIELD_LABELS = {
  name: 'Organization name',
  slug: 'Slug',
  industry: 'Industry',
  headquarters: 'Headquarters',
  country: 'Country',
  address: 'Address',
  adminName: 'Admin name',
  adminEmail: 'Admin email',
  adminPassword: 'Admin password',
};

interface CreateOrganizationModalProps {
  open: boolean;
  onClose: () => void;
}

const FORM_ID = 'create-organization-form';

const INDUSTRY_SUGGESTIONS = [
  'Construction',
  'Infrastructure',
  'Real estate',
  'Interiors and fit-out',
  'Engineering services',
];

const STATUS_OPTIONS: Record<(typeof ORGANIZATION_STATUSES)[number], string> = {
  ACTIVE: 'Active (users can sign in)',
  SUSPENDED: 'Suspended (set up now, open later)',
};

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
    industry: 'Construction',
    headquarters: '',
    country: 'India',
    address: '',
    status: 'ACTIVE',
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
    const result = validateInput(createOrganizationSchema, values, FIELD_LABELS);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    create.mutate(result.data, {
      onSuccess: (organization) => {
        toast.success(
          `Created ${organization.name}`,
          organization.status === 'ACTIVE'
            ? `${values.adminName.trim()} can now sign in as its administrator.`
            : 'It is suspended: activate it when its users should be able to sign in.',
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
          setFormError(apiErrorMessage(error));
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
        {formError && <Alert>{formError}</Alert>}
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

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Industry" error={errors.industry} required>
            <Input
              value={values.industry}
              onChange={(event) => set('industry', event.target.value)}
              list="organization-industries"
              autoComplete="off"
            />
          </Field>
          <Field label="Status" error={errors.status} required>
            <Select value={values.status} onChange={(event) => set('status', event.target.value)}>
              {ORGANIZATION_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {STATUS_OPTIONS[status]}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Headquarters"
            error={errors.headquarters}
            hint="City of the head office."
            required
          >
            <Input
              value={values.headquarters}
              onChange={(event) => set('headquarters', event.target.value)}
              autoComplete="off"
            />
          </Field>
          <Field label="Country" error={errors.country} required>
            <Input
              value={values.country}
              onChange={(event) => set('country', event.target.value)}
              autoComplete="off"
            />
          </Field>
        </div>
        <datalist id="organization-industries">
          {INDUSTRY_SUGGESTIONS.map((industry) => (
            <option key={industry} value={industry} />
          ))}
        </datalist>
        <Field label="Address" error={errors.address} required>
          <Textarea
            value={values.address}
            onChange={(event) => set('address', event.target.value)}
            rows={2}
            placeholder="Building, street, area, city - PIN"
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
