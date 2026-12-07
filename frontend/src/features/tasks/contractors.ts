import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { AssignmentDto, ContractorDto, Page } from '@site/shared';
import { useAuth } from '@/features/auth/auth-context';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';

export interface ContractorOption {
  id: string;
  name: string;
}

/**
 * Contractors who can be given a task in this project: those with an active assignment on it (the
 * API refuses anyone else with CONTRACTOR_NOT_ASSIGNED). Kept under `contractors`, so assigning a
 * contractor to the project refreshes it.
 */
export function useProjectContractors(projectId: string | undefined) {
  const { can } = useAuth();
  return useQuery({
    queryKey: [...qk.contractors.all, 'assignments', 'project', projectId ?? '', 'active'] as const,
    queryFn: ({ signal }) =>
      api.get<Page<AssignmentDto>>('/assignments', {
        query: { projectId, status: 'ACTIVE', limit: 100 },
        signal,
      }),
    enabled: Boolean(projectId) && can('contractors', 'VIEW'),
    select: (page): ContractorOption[] => {
      const byId = new Map<string, string>();
      for (const a of page.data) byId.set(a.contractorId, a.contractorName);
      return [...byId].map(([id, name]) => ({ id, name }));
    },
  });
}

/** "Imran Shaikh (BrightWire Electricals)", or just the name for an in-house crew. */
export function contractorLabel(name: string, company: string): string {
  return company ? `${name} (${company})` : name;
}

/** Contractor labels by id, for cards and pickers (one request for the whole organization). */
export function useContractorNames(): Map<string, string> {
  const { can } = useAuth();
  const query = useQuery({
    queryKey: qk.contractors.list({ purpose: 'names', limit: 100 }),
    queryFn: ({ signal }) =>
      api.get<Page<ContractorDto>>('/contractors', { query: { limit: 100 }, signal }),
    enabled: can('contractors', 'VIEW'),
    staleTime: 60_000,
  });
  return useMemo(
    () => new Map((query.data?.data ?? []).map((c) => [c.id, contractorLabel(c.name, c.company)])),
    [query.data],
  );
}
