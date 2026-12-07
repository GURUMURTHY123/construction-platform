import { useState } from 'react';
import { Eye, Info, Pencil, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import type { RoleDto } from '@site/shared';
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  IconButton,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  useToast,
} from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/features/auth/auth-context';
import { plural } from '@/lib/format';
import { countUsersWithRole, useDeleteRole, useRoles } from '../api';
import { summarizePermissions } from '../permission-labels';
import { RoleEditorModal } from './RoleEditorModal';
import { apiErrorMessage } from '@/lib/api-errors';

export function RolesTab() {
  const { can } = useAuth();
  const toast = useToast();
  const canManage = can('roles', 'FULL');
  const roles = useRoles();
  const remove = useDeleteRole();

  // `editing` holds the role being edited, `'new'` for the create form, null when closed.
  const [editing, setEditing] = useState<RoleDto | 'new' | null>(null);
  const [deleting, setDeleting] = useState<RoleDto | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [savedNote, setSavedNote] = useState(false);

  const closeDelete = () => {
    setDeleting(null);
    setDeleteError('');
  };

  const confirmDelete = (role: RoleDto) => {
    setDeleteError('');
    remove.mutate(role.id, {
      onSuccess: () => {
        toast.success(`Deleted role "${role.name}"`);
        closeDelete();
      },
      onError: async (error) => {
        const code = error instanceof ApiError ? error.code : '';
        if (code === 'ROLE_IN_USE') {
          // The error does not say how many; ask, so the message can name the exact number.
          const count = await countUsersWithRole(role.key).catch(() => null);
          setDeleteError(
            count
              ? `Move the ${plural(count, 'user')} with this role to another role first, then delete it.`
              : 'Move the users with this role to another role first, then delete it.',
          );
          return;
        }
        setDeleteError(
          apiErrorMessage(error, { ROLE_LOCKED: 'Built-in roles cannot be deleted.' }),
        );
      },
    });
  };

  if (roles.isError && !roles.data) {
    return (
      <ErrorState
        title="Could not load roles"
        message="Check your connection and try again."
        onRetry={() => void roles.refetch()}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-ink-muted">
          Roles decide what people can see and change. Built-in roles come with every organization;
          create your own for special cases.
        </p>
        {canManage && (
          <Button leadingIcon={<Plus className="size-4" />} onClick={() => setEditing('new')}>
            New role
          </Button>
        )}
      </div>

      {savedNote && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-control bg-info-soft px-3 py-2.5 text-sm text-info-ink"
        >
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <p className="flex-1">
            People signed in now will get the new permissions when their session refreshes.
          </p>
          <button
            type="button"
            aria-label="Dismiss note"
            onClick={() => setSavedNote(false)}
            className="rounded-control p-0.5 hover:bg-info/10"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
      )}

      {roles.isPending ? (
        <div className="flex flex-col gap-2">
          <span role="status" className="sr-only">
            Loading roles
          </span>
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-12 w-full" />
          ))}
        </div>
      ) : roles.data.data.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="size-6" />}
          title="No roles yet"
          description="Roles appear here once the organization is set up."
        />
      ) : (
        <Table label="Roles">
          <TableHead>
            <TableRow className="hover:bg-transparent">
              <TableHeaderCell>Role</TableHeaderCell>
              <TableHeaderCell>Key</TableHeaderCell>
              <TableHeaderCell>Type</TableHeaderCell>
              <TableHeaderCell>Access</TableHeaderCell>
              <TableHeaderCell>
                <span className="sr-only">Actions</span>
              </TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {roles.data.data.map((role) => {
              const readOnly = !canManage || role.key === 'ORG_ADMIN';
              return (
                <TableRow key={role.id}>
                  <TableCell className="font-medium">{role.name}</TableCell>
                  <TableCell>
                    <code className="rounded-control bg-surface-sunken px-1.5 py-0.5 text-xs text-ink-muted">
                      {role.key}
                    </code>
                  </TableCell>
                  <TableCell>
                    <Badge tone={role.isSystem ? 'neutral' : 'brand'}>
                      {role.isSystem ? 'System' : 'Custom'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-ink-muted">
                    {summarizePermissions(role.permissions)}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <IconButton
                        aria-label={`${readOnly ? 'View' : 'Edit'} ${role.name}`}
                        icon={readOnly ? <Eye className="size-4" /> : <Pencil className="size-4" />}
                        onClick={() => setEditing(role)}
                      />
                      {canManage && !role.isSystem && (
                        <IconButton
                          aria-label={`Delete ${role.name}`}
                          icon={<Trash2 className="size-4" />}
                          onClick={() => setDeleting(role)}
                        />
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      <RoleEditorModal
        open={editing !== null}
        role={editing === 'new' ? null : editing}
        canManage={canManage}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          setSavedNote(true);
        }}
      />

      <ConfirmDialog
        open={deleting !== null}
        title={`Delete role "${deleting?.name ?? ''}"?`}
        tone="danger"
        confirmLabel="Delete role"
        loading={remove.isPending}
        onCancel={closeDelete}
        onConfirm={() => deleting && confirmDelete(deleting)}
        description={
          <div className="flex flex-col gap-3">
            <p>This cannot be undone. A role can only be deleted when nobody holds it.</p>
            {deleteError && (
              <p role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-danger-ink">
                {deleteError}
              </p>
            )}
          </div>
        }
      />
    </div>
  );
}
