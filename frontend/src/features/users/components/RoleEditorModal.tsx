import { useState, type FormEvent } from 'react';
import { Lock } from 'lucide-react';
import {
  MODULES,
  createRoleSchema,
  updateRoleSchema,
  type AccessLevel,
  type ModuleName,
  type PermissionMap,
  type RoleDto,
  type UpdateRoleInput,
} from '@site/shared';
import { ApiError } from '@/lib/api';
import { Alert, Button, Field, Input, Modal, useToast } from '@/components/ui';
import { useCreateRole, useUpdateRole } from '../api';
import { PermissionMatrix } from './PermissionMatrix';
import { apiErrorMessage, apiFieldErrors, type FieldErrors } from '@/lib/api-errors';
import { validateInput } from '@/lib/forms';

/** Words shown in validation messages for each field. */
const FIELD_LABELS = { name: 'Role name', permissions: 'Permissions' };

interface RoleEditorModalProps {
  open: boolean;
  /** The role to edit, or null to create a new one. */
  role: RoleDto | null;
  /** False when the user may only look (no `roles` FULL access). */
  canManage: boolean;
  onClose: () => void;
  onSaved: () => void;
}

const FORM_ID = 'role-editor-form';

/** A new role starts with only the dashboard, so it can at least open the app's home page. */
function blankPermissions(): PermissionMap {
  const none = Object.fromEntries(MODULES.map((module) => [module, 'NONE'])) as PermissionMap;
  return { ...none, dashboard: 'VIEW' };
}

export function RoleEditorModal({ open, ...props }: RoleEditorModalProps) {
  return open ? <RoleEditorDialog key={props.role?.id ?? 'new'} {...props} /> : null;
}

function RoleEditorDialog({
  role,
  canManage,
  onClose,
  onSaved,
}: Omit<RoleEditorModalProps, 'open'>) {
  const toast = useToast();
  const create = useCreateRole();
  const update = useUpdateRole();
  const saving = create.isPending || update.isPending;

  const [name, setName] = useState(role?.name ?? '');
  const [permissions, setPermissions] = useState<PermissionMap>(
    role ? { ...role.permissions } : blankPermissions(),
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');

  // The Organization Admin role is locked server-side (ROLE_LOCKED) so an organization can never
  // lock itself out; the editor mirrors that by being read-only.
  const locked = role?.key === 'ORG_ADMIN';
  const readOnly = !canManage || locked;
  const nameLocked = readOnly || Boolean(role?.isSystem);

  const changePermission = (module: ModuleName, level: AccessLevel) =>
    setPermissions((current) => ({ ...current, [module]: level }));

  const permissionsChanged = role
    ? MODULES.some((module) => permissions[module] !== role.permissions[module])
    : true;
  const nameChanged = !role || name.trim() !== role.name;
  const hasChanges = !role || nameChanged || permissionsChanged;

  const handleError = (error: unknown) => {
    const code = error instanceof ApiError ? error.code : '';
    const fromServer = apiFieldErrors(error);
    if (code === 'ROLE_NAME_TAKEN') {
      setErrors({ name: 'Another role already uses this name.' });
    } else if (Object.keys(fromServer).length > 0) {
      setErrors(fromServer);
    } else {
      setFormError(
        apiErrorMessage(error, {
          ROLE_LOCKED:
            'This role is locked. Organization Admin cannot be edited and built-in roles cannot be renamed.',
        }),
      );
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    if (readOnly) return;

    if (!role) {
      const result = validateInput(createRoleSchema, { name, permissions }, FIELD_LABELS);
      if (!result.ok) return setErrors(result.errors);
      setErrors({});
      create.mutate(result.data, {
        onSuccess: (saved) => {
          toast.success(`Created role "${saved.name}"`);
          onSaved();
        },
        onError: handleError,
      });
      return;
    }

    // Edits send only what changed; system roles keep their name.
    const patch: UpdateRoleInput = {};
    if (!nameLocked && nameChanged) patch.name = name.trim();
    if (permissionsChanged) patch.permissions = permissions;
    const result = validateInput(updateRoleSchema, patch, FIELD_LABELS);
    if (!result.ok) return setErrors(result.errors);
    setErrors({});
    update.mutate(
      { id: role.id, patch: result.data },
      {
        onSuccess: (saved) => {
          toast.success(`Saved role "${saved.name}"`);
          onSaved();
        },
        onError: handleError,
      },
    );
  };

  return (
    <Modal
      open
      size="lg"
      onClose={saving ? () => undefined : onClose}
      title={role ? (readOnly ? `Role: ${role.name}` : `Edit role: ${role.name}`) : 'New role'}
      description="Choose how much access this role has in each area."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            {readOnly ? 'Close' : 'Cancel'}
          </Button>
          {!readOnly && (
            <Button type="submit" form={FORM_ID} loading={saving} disabled={!hasChanges}>
              {role ? 'Save role' : 'Create role'}
            </Button>
          )}
        </>
      }
    >
      <form id={FORM_ID} onSubmit={submit} noValidate className="flex flex-col gap-4">
        {locked && (
          <div className="flex items-start gap-2 rounded-control bg-info-soft px-3 py-2.5 text-sm text-info-ink">
            <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>
              The Organization Admin role is locked and read-only, so an organization can never lose
              its ability to manage itself.
            </span>
          </div>
        )}
        {formError && <Alert>{formError}</Alert>}
        <Field
          label="Role name"
          error={errors.name}
          hint={role?.isSystem && !locked ? 'Built-in roles keep their name.' : undefined}
          required
        >
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            disabled={nameLocked}
            maxLength={60}
            autoComplete="off"
            data-autofocus={nameLocked ? undefined : true}
          />
        </Field>
        <div>
          <h3 className="mb-2 text-sm font-semibold text-ink">Permissions</h3>
          <PermissionMatrix value={permissions} onChange={changePermission} readOnly={readOnly} />
        </div>
      </form>
    </Modal>
  );
}
