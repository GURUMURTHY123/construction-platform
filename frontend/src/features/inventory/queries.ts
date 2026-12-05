import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type {
  MaterialDto,
  MaterialRequestDto,
  Page,
  ProjectDto,
  StockMovementDto,
  UserDto,
} from '@site/shared';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';
import { useAuth } from '@/features/auth/auth-context';

export const PAGE_SIZE = 20;

export interface MaterialListParams {
  page: number;
  q: string;
  lowStock: boolean;
  unit: string;
  sort: string;
}

/** The paged materials table. Keeps the previous page on screen while the next one loads. */
export function useMaterialsQuery(params: MaterialListParams) {
  const query = {
    page: params.page,
    limit: PAGE_SIZE,
    q: params.q,
    lowStock: params.lowStock ? 'true' : undefined,
    unit: params.unit,
    sort: params.sort,
  };
  return useQuery({
    queryKey: qk.materials.list(query),
    queryFn: ({ signal }) => api.get<Page<MaterialDto>>('/materials', { query, signal }),
    placeholderData: keepPreviousData,
  });
}

/** Up to 100 materials for pickers (the request dialog). Invalidated with the rest of `materials`. */
export function useMaterialOptions(enabled = true) {
  const query = { limit: 100 };
  return useQuery({
    queryKey: qk.materials.list({ ...query, purpose: 'options' }),
    queryFn: ({ signal }) => api.get<Page<MaterialDto>>('/materials', { query, signal }),
    enabled,
  });
}

/** Projects for filters and pickers, plus an id -> project lookup for table cells. */
export function useProjectOptions() {
  const query = { limit: 100 };
  const result = useQuery({
    queryKey: qk.projects.list(query),
    queryFn: ({ signal }) => api.get<Page<ProjectDto>>('/projects', { query, signal }),
    staleTime: 60_000,
  });
  const projects = result.data?.data ?? [];
  const byId = new Map(projects.map((project) => [project.id, project]));
  return { ...result, projects, byId };
}

export interface MovementParams {
  materialId: string;
  type: string;
  page: number;
}

/** The ledger for one material. Its key sits under `materials/detail/<id>`, so any stock event refreshes it. */
export function useMovementsQuery({ materialId, type, page }: MovementParams) {
  const query = { page, limit: PAGE_SIZE, type };
  return useQuery({
    queryKey: [...qk.materials.detail(materialId), 'movements', query] as const,
    queryFn: ({ signal }) =>
      api.get<Page<StockMovementDto>>(`/materials/${materialId}/movements`, { query, signal }),
    placeholderData: keepPreviousData,
  });
}

export interface RequestListParams {
  page: number;
  status: string;
  projectId: string;
  mine: boolean;
}

export function useRequestsQuery(params: RequestListParams) {
  const query = {
    page: params.page,
    limit: PAGE_SIZE,
    status: params.status,
    projectId: params.projectId,
    mine: params.mine ? 'true' : undefined,
  };
  return useQuery({
    queryKey: qk.materialRequests.list(query),
    queryFn: ({ signal }) =>
      api.get<Page<MaterialRequestDto>>('/material-requests', { query, signal }),
    placeholderData: keepPreviousData,
  });
}

/**
 * Names for the user ids on ledger rows. Only people who may list users can resolve them; for everyone
 * else the lookup is skipped and the ledger falls back to a short id.
 */
export function useUserNames() {
  const { can } = useAuth();
  const allowed = can('users', 'VIEW');
  const query = { limit: 100 };
  const result = useQuery({
    queryKey: qk.users.list(query),
    queryFn: ({ signal }) => api.get<Page<UserDto>>('/users', { query, signal }),
    enabled: allowed,
    staleTime: 60_000,
    retry: false,
  });
  const names = new Map((result.data?.data ?? []).map((user) => [user.id, user.name]));
  return (id: string | null): string => {
    if (!id) return 'System';
    return names.get(id) ?? `User …${id.slice(-6)}`;
  };
}
