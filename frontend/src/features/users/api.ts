import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateRoleInput,
  CreateUserInput,
  Page,
  RoleDto,
  SetupLinkDto,
  UpdateRoleInput,
  UpdateUserInput,
  UserCreatedDto,
  UserDto,
} from '@site/shared';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';

export interface UserListParams {
  page: number;
  limit?: number;
  q?: string;
  roleKey?: string;
  /** The API takes the strings 'true' and 'false'. */
  isActive?: string;
  sort?: string;
}

export function useUsers(params: UserListParams) {
  return useQuery({
    queryKey: qk.users.list({ ...params }),
    queryFn: ({ signal }) => api.get<Page<UserDto>>('/users', { query: { ...params }, signal }),
    // Keep showing the previous page while the next one loads, so the table does not flash.
    placeholderData: keepPreviousData,
  });
}

/** Up to 100 users for "pick a person" dropdowns (audit filter, assignment pickers). */
export function useUserOptions(enabled = true) {
  return useQuery({
    queryKey: qk.users.list({ limit: 100, purpose: 'options' }),
    queryFn: ({ signal }) =>
      api.get<Page<UserDto>>('/users', { query: { limit: 100, sort: 'name:asc' }, signal }),
    enabled,
    staleTime: 60_000,
  });
}

/** Roles of the organization. Needs `roles` access, so callers pass `enabled`. */
export function useRoles(enabled = true) {
  return useQuery({
    queryKey: qk.roles.list({ limit: 100 }),
    queryFn: ({ signal }) => api.get<Page<RoleDto>>('/roles', { query: { limit: 100 }, signal }),
    enabled,
  });
}

export function useCreateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateUserInput) => api.post<UserCreatedDto>('/users', input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: qk.users.all });
      // A Contractor-role user also creates a contractor profile.
      void queryClient.invalidateQueries({ queryKey: qk.contractors.all });
    },
  });
}

/** A fresh one-time setup link for a user (the earlier one stops working). */
export function useNewSetupLink() {
  return useMutation({
    mutationFn: (userId: string) => api.post<SetupLinkDto>(`/users/${userId}/setup-link`),
  });
}

export function useUpdateUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: UpdateUserInput }) =>
      api.patch<UserDto>(`/users/${id}`, patch),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.users.all }),
  });
}

export function useCreateRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateRoleInput) => api.post<RoleDto>('/roles', input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.roles.all }),
  });
}

export function useUpdateRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: UpdateRoleInput }) =>
      api.patch<RoleDto>(`/roles/${id}`, patch),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.roles.all }),
  });
}

export function useDeleteRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`/roles/${id}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.roles.all }),
  });
}

/** How many users currently hold a role. Used to explain why a role cannot be deleted yet. */
export async function countUsersWithRole(roleKey: string): Promise<number> {
  const result = await api.get<Page<UserDto>>('/users', { query: { roleKey, limit: 1 } });
  return result.total;
}
