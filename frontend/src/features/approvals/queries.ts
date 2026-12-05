import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  ROLE_LABELS,
  type ApprovalDto,
  type Page,
  type RoleDto,
  type RoleKey,
  type WorkflowDto,
} from '@site/shared';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { useAuth } from '@/features/auth/auth-context';

export const APPROVALS_PAGE_SIZE = 10;

/** Workflows sit under `approvals`, so invalidating `qk.approvals.all` refreshes them as well. */
export const workflowsKey = [...qk.approvals.all, 'workflows'] as const;

export interface ApprovalListParams {
  view?: 'toDecide' | 'requestedByMe';
  status: string;
  type: string;
  projectId: string;
  page: number;
  limit?: number;
}

export function useApprovalsQuery(params: ApprovalListParams, enabled = true) {
  const query = {
    view: params.view,
    status: params.status,
    type: params.type,
    projectId: params.projectId,
    page: params.page,
    limit: params.limit ?? APPROVALS_PAGE_SIZE,
  };
  return useQuery({
    queryKey: qk.approvals.list(query),
    queryFn: ({ signal }) => api.get<Page<ApprovalDto>>('/approvals', { query, signal }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** One approval by id, for the `?focus=` link that may point at an item outside the visible list. */
export function useApprovalQuery(id: string) {
  return useQuery({
    queryKey: qk.approvals.detail(id),
    queryFn: ({ signal }) => api.get<ApprovalDto>(`/approvals/${id}`, { signal }),
    retry: false,
  });
}

export function useWorkflowsQuery() {
  return useQuery({
    queryKey: workflowsKey,
    queryFn: ({ signal }) => api.get<WorkflowDto[]>('/approval-workflows', { signal }),
  });
}

export function useRolesQuery(enabled: boolean) {
  const query = { limit: 100 };
  return useQuery({
    queryKey: qk.roles.list(query),
    queryFn: ({ signal }) => api.get<Page<RoleDto>>('/roles', { query, signal }),
    enabled,
    retry: false,
    staleTime: 60_000,
  });
}

/**
 * Turns a role key into a name people recognise. System roles have fixed labels; custom role names
 * come from the roles API, which only some people may read, so a custom key falls back to a generic label.
 */
export function useRoleLabeler(): (key: string) => string {
  const { can } = useAuth();
  const roles = useRolesQuery(can('roles', 'VIEW'));
  const names = new Map((roles.data?.data ?? []).map((role) => [role.key, role.name]));
  return (key) => names.get(key) ?? ROLE_LABELS[key as RoleKey] ?? 'Custom role';
}
