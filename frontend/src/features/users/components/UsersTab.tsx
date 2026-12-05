import { useState } from 'react';
import { Pencil, Plus, Users } from 'lucide-react';
import { ROLE_KEYS, ROLE_LABELS, type UserDto } from '@site/shared';
import {
  Avatar,
  Badge,
  Button,
  EmptyState,
  ErrorState,
  IconButton,
  Pagination,
  Select,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableEmptyRow,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { formatDate } from '@/lib/format';
import { useRoles, useUsers } from '../api';
import { useUrlParams } from '../use-url-params';
import { CreateUserModal } from './CreateUserModal';
import { EditUserModal } from './EditUserModal';
import { RoleBadge } from './RoleBadge';
import { SearchBox } from './SearchBox';
import { SortHeader } from './SortHeader';

const PAGE_SIZE = 10;
const DEFAULT_SORT = 'name:asc';
const COLUMN_COUNT = 6;

export function UsersTab() {
  const { user: me, can } = useAuth();
  const url = useUrlParams();
  const canManage = can('users', 'FULL');
  // Listing roles needs its own permission; without it the filter falls back to the system roles.
  const canReadRoles = can('roles', 'VIEW');

  const q = url.get('q');
  const roleKey = url.get('role');
  const isActive = url.get('active');
  const sort = url.get('sort') || DEFAULT_SORT;

  const users = useUsers({
    page: url.page,
    limit: PAGE_SIZE,
    q,
    roleKey,
    isActive,
    sort,
  });
  const roles = useRoles(canReadRoles);

  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<UserDto | null>(null);

  const roleFilterOptions = roles.data
    ? roles.data.data.map((role) => ({ value: role.key, label: role.name }))
    : ROLE_KEYS.filter((key) => key !== 'SUPER_ADMIN').map((key) => ({
        value: key,
        label: ROLE_LABELS[key],
      }));
  const hasFilters = Boolean(q || roleKey || isActive);
  const rows = users.data?.data ?? [];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1 sm:max-w-sm">
          <SearchBox
            label="Search users"
            placeholder="Search by name or email"
            value={q}
            onSearch={(value) => url.set({ q: value })}
          />
        </div>
        <div className="w-full sm:w-48">
          <Select
            aria-label="Filter by role"
            value={roleKey}
            onChange={(event) => url.set({ role: event.target.value })}
          >
            <option value="">All roles</option>
            {roleFilterOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>
        <div className="w-full sm:w-40">
          <Select
            aria-label="Filter by status"
            value={isActive}
            onChange={(event) => url.set({ active: event.target.value })}
          >
            <option value="">Any status</option>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </Select>
        </div>
        {hasFilters && (
          <Button variant="ghost" onClick={() => url.set({ q: null, role: null, active: null })}>
            Clear filters
          </Button>
        )}
        {canManage && (
          <Button
            className="sm:ml-auto"
            leadingIcon={<Plus className="size-4" />}
            onClick={() => setCreating(true)}
          >
            New user
          </Button>
        )}
      </div>

      {users.isError && !users.data ? (
        <ErrorState
          title="Could not load users"
          message="Check your connection and try again."
          onRetry={() => void users.refetch()}
        />
      ) : (
        <>
          <div aria-busy={users.isFetching} className={users.isPlaceholderData ? 'opacity-60' : ''}>
            <Table label="Users">
              <TableHead>
                <TableRow className="hover:bg-transparent">
                  <SortHeader
                    label="Name"
                    field="name"
                    sort={sort}
                    onSort={(next) => url.set({ sort: next })}
                  />
                  <SortHeader
                    label="Email"
                    field="email"
                    sort={sort}
                    onSort={(next) => url.set({ sort: next })}
                  />
                  <TableHeaderCell>Role</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <SortHeader
                    label="Created"
                    field="createdAt"
                    sort={sort}
                    onSort={(next) => url.set({ sort: next })}
                  />
                  <TableHeaderCell>
                    <span className="sr-only">Actions</span>
                  </TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {users.isPending ? (
                  <LoadingRows />
                ) : rows.length === 0 ? (
                  <TableEmptyRow colSpan={COLUMN_COUNT}>
                    <EmptyState
                      icon={<Users className="size-6" />}
                      title={hasFilters ? 'No users match these filters' : 'No users yet'}
                      description={
                        hasFilters
                          ? 'Try a different search or clear the filters.'
                          : 'Create the first user to give someone access.'
                      }
                      action={
                        hasFilters ? (
                          <Button
                            variant="secondary"
                            onClick={() => url.set({ q: null, role: null, active: null })}
                          >
                            Clear filters
                          </Button>
                        ) : canManage ? (
                          <Button
                            leadingIcon={<Plus className="size-4" />}
                            onClick={() => setCreating(true)}
                          >
                            New user
                          </Button>
                        ) : undefined
                      }
                    />
                  </TableEmptyRow>
                ) : (
                  rows.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <Avatar name={row.name} size="sm" />
                          <span className="font-medium">{row.name}</span>
                          {row.id === me?.id && <Badge tone="brand">You</Badge>}
                        </div>
                      </TableCell>
                      <TableCell className="text-ink-muted">{row.email}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <RoleBadge roleKey={row.roleKey} roles={roles.data?.data} />
                          {row.contractorId && <Badge>Contractor login</Badge>}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge tone={row.isActive ? 'success' : 'neutral'}>
                          {row.isActive ? 'Active' : 'Inactive'}
                        </Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-ink-muted">
                        {formatDate(row.createdAt)}
                      </TableCell>
                      <TableCell className="text-right">
                        {canManage && (
                          <IconButton
                            aria-label={`Edit ${row.name}`}
                            icon={<Pencil className="size-4" />}
                            onClick={() => setEditing(row)}
                          />
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
          {users.data && users.data.total > 0 && (
            <Pagination
              page={users.data.page}
              totalPages={users.data.totalPages}
              total={users.data.total}
              itemLabel="users"
              disabled={users.isPlaceholderData}
              onPageChange={(page) => url.set({ page: String(page) }, { push: true })}
            />
          )}
        </>
      )}

      <CreateUserModal
        open={creating}
        onClose={() => setCreating(false)}
        roles={roles.data?.data ?? []}
      />
      <EditUserModal
        user={editing}
        onClose={() => setEditing(null)}
        roles={canReadRoles ? (roles.data?.data ?? []) : null}
        currentUserId={me?.id ?? ''}
      />
    </div>
  );
}

function LoadingRows() {
  return (
    <>
      {Array.from({ length: 5 }, (_, index) => (
        <TableRow key={index}>
          {Array.from({ length: COLUMN_COUNT }, (_, cell) => (
            <TableCell key={cell}>
              <Skeleton className="h-5 w-full max-w-40" />
            </TableCell>
          ))}
        </TableRow>
      ))}
      <tr>
        <td className="sr-only" colSpan={COLUMN_COUNT}>
          <span role="status">Loading users</span>
        </td>
      </tr>
    </>
  );
}
