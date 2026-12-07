import { useState, type FormEvent } from 'react';
import { updateUserSchema, type RoleDto, type UpdateUserInput, type UserDto } from '@site/shared';
import { ApiError } from '@/lib/api';
import { Alert, Button, Checkbox, Field, Input, Modal, Select, useToast } from '@/components/ui';
import { useUpdateUser } from '../api';
import { PasswordField } from '@/components/forms/PasswordField';
import { roleLabel } from './RoleBadge';
import { Switch } from './Switch';
import { apiErrorMessage, apiFieldErrors, type FieldErrors } from '@/lib/api-errors';
import { validateInput } from '@/lib/forms';

/** Words shown in validation messages for each field. */
const FIELD_LABELS = { name: 'Name', password: 'Password', roleId: 'Role' };

interface EditUserModalProps {
  /** The user being edited; null keeps the dialog closed. */
  user: UserDto | null;
  onClose: () => void;
  /** Null when the signed-in user cannot read roles (the role then cannot be changed here). */
  roles: readonly RoleDto[] | null;
  currentUserId: string;
}

const FORM_ID = 'edit-user-form';

export function EditUserModal({ user, ...props }: EditUserModalProps) {
  // Keyed by id so switching from one user to another never reuses stale form state.
  return user ? <EditUserDialog key={user.id} user={user} {...props} /> : null;
}

function EditUserDialog({
  user,
  onClose,
  roles,
  currentUserId,
}: Omit<EditUserModalProps, 'user'> & { user: UserDto }) {
  const toast = useToast();
  const update = useUpdateUser();
  const [name, setName] = useState(user.name);
  const [roleId, setRoleId] = useState(user.roleId ?? '');
  const [isActive, setIsActive] = useState(user.isActive);
  const [resetPassword, setResetPassword] = useState(false);
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState('');

  const isSelf = user.id === currentUserId;
  const isContractor = user.contractorId !== null;
  // Why a control is locked, shown as its hint so the person knows what to do instead.
  const roleLock = isContractor
    ? 'Contractor logins get their role from the Contractors area, so it cannot be changed here.'
    : isSelf
      ? 'You cannot change your own role.'
      : roles === null
        ? 'You need access to roles to change this.'
        : undefined;
  const statusLock = isSelf ? 'You cannot deactivate yourself.' : undefined;

  // Staff cannot become a contractor here: a contractor login needs its contractor profile.
  const roleOptions: Array<{ id: string; name: string }> = (roles ?? [])
    .filter((role) => role.key !== 'CONTRACTOR' || isContractor)
    .map(({ id, name }) => ({ id, name }));
  if (user.roleId && !roleOptions.some((role) => role.id === user.roleId)) {
    // Show the current role even when the list is unavailable, so the select is never blank.
    roleOptions.push({ id: user.roleId, name: roleLabel(user.roleKey, roles ?? undefined) });
  }

  // Send only what changed: the API rejects an empty update, and it keeps the audit trail honest.
  const patch: UpdateUserInput = {};
  if (name.trim() !== user.name) patch.name = name.trim();
  if (!roleLock && roleId && roleId !== user.roleId) patch.roleId = roleId;
  if (!statusLock && isActive !== user.isActive) patch.isActive = isActive;
  if (resetPassword) patch.password = password;
  const hasChanges = Object.keys(patch).length > 0;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFormError('');
    const result = validateInput(updateUserSchema, patch, FIELD_LABELS);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    update.mutate(
      { id: user.id, patch: result.data },
      {
        onSuccess: (saved) => {
          toast.success(`Saved ${saved.name}`);
          onClose();
        },
        onError: (error) => {
          const code = error instanceof ApiError ? error.code : '';
          const fromServer = apiFieldErrors(error);
          if (Object.keys(fromServer).length > 0) setErrors(fromServer);
          else if (code === 'INVALID_ROLE') {
            setErrors({ roleId: 'That role is no longer available. Pick another one.' });
          } else {
            setFormError(
              apiErrorMessage(error, {
                CANNOT_MODIFY_SELF:
                  'You cannot change your own role or deactivate yourself. Ask another administrator to do it.',
                CONTRACTOR_ROLE_FIXED:
                  'Contractor logins are managed from the Contractors tab, so this role cannot change here.',
                LAST_ADMIN:
                  'This is the last active administrator. Make another person an administrator first.',
              }),
            );
          }
        },
      },
    );
  };

  return (
    <Modal
      open
      onClose={update.isPending ? () => undefined : onClose}
      title="Edit user"
      description={user.email}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={update.isPending}>
            Cancel
          </Button>
          <Button type="submit" form={FORM_ID} loading={update.isPending} disabled={!hasChanges}>
            Save changes
          </Button>
        </>
      }
    >
      <form id={FORM_ID} onSubmit={submit} noValidate className="flex flex-col gap-4">
        {formError && <Alert>{formError}</Alert>}
        <Field label="Full name" error={errors.name} required>
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="off"
            data-autofocus
          />
        </Field>
        <Field label="Role" error={errors.roleId} hint={roleLock}>
          <Select
            value={roleId}
            onChange={(event) => setRoleId(event.target.value)}
            disabled={Boolean(roleLock)}
          >
            {!roleId && <option value="">No role</option>}
            {roleOptions.map((role) => (
              <option key={role.id} value={role.id}>
                {role.name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex flex-col gap-1">
          <Switch
            label="Active"
            description="Inactive users cannot sign in."
            checked={isActive}
            onChange={setIsActive}
            disabled={Boolean(statusLock)}
          />
          {statusLock && <p className="text-sm text-ink-muted">{statusLock}</p>}
        </div>
        <div className="flex flex-col gap-3 rounded-control border bg-surface-sunken p-3">
          <Checkbox
            label="Set a new password"
            checked={resetPassword}
            onChange={(event) => {
              setResetPassword(event.target.checked);
              if (!event.target.checked) setPassword('');
            }}
          />
          {resetPassword && (
            <PasswordField
              label="New password"
              value={password}
              onChange={setPassword}
              error={errors.password}
              required
            />
          )}
        </div>
      </form>
    </Modal>
  );
}
