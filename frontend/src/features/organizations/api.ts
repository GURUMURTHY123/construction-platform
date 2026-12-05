import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateOrganizationInput,
  OrganizationDto,
  OrganizationStatus,
  Page,
} from '@site/shared';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';

export interface OrganizationListParams {
  page: number;
  limit?: number;
  status?: string;
}

export function useOrganizations(params: OrganizationListParams) {
  return useQuery({
    queryKey: qk.organizations.list({ ...params }),
    queryFn: ({ signal }) =>
      api.get<Page<OrganizationDto>>('/organizations', { query: { ...params }, signal }),
    placeholderData: keepPreviousData,
  });
}

/**
 * The number of organizations with one status, read from the `total` of a one-row page. The
 * summary strip stays correct however the table below is filtered or paged.
 */
export function useOrganizationCount(status: OrganizationStatus) {
  return useQuery({
    queryKey: qk.organizations.list({ status, limit: 1, purpose: 'count' }),
    queryFn: ({ signal }) =>
      api.get<Page<OrganizationDto>>('/organizations', {
        query: { status, limit: 1 },
        signal,
      }),
    select: (page) => page.total,
  });
}

export function useCreateOrganization() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateOrganizationInput) =>
      api.post<OrganizationDto>('/organizations', input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.organizations.all }),
  });
}

export function useSetOrganizationStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: OrganizationStatus }) =>
      api.patch<OrganizationDto>(`/organizations/${id}`, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.organizations.all }),
  });
}
