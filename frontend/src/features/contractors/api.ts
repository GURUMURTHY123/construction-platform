import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AssignmentDto,
  ContractorDto,
  CreateAssignmentInput,
  ContractorStatus,
  Page,
  ProgressDto,
  ProjectDto,
  SubmitProgressInput,
  UpdateAssignmentInput,
  UpdateContractorInput,
} from '@site/shared';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';

/** Extra cache keys under `qk.contractors.all`, so one invalidation refreshes all of them. */
export const contractorKeys = {
  assignments: (contractorId: string) =>
    [...qk.contractors.all, 'assignments', contractorId] as const,
  progress: (assignmentId: string, page: number) =>
    [...qk.contractors.all, 'progress', assignmentId, page] as const,
};

// ---- contractors

export interface ContractorFilters {
  q?: string;
  trade?: string;
  status?: ContractorStatus;
  sort?: string;
  page: number;
  limit: number;
}

export function useContractorList(filters: ContractorFilters) {
  return useQuery({
    queryKey: qk.contractors.list({ ...filters }),
    queryFn: ({ signal }) =>
      api.get<Page<ContractorDto>>('/contractors', { query: { ...filters }, signal }),
    // Keep showing the old rows while a new filter loads, so the table does not flash empty.
    placeholderData: keepPreviousData,
  });
}

export function useContractor(contractorId: string) {
  return useQuery({
    queryKey: qk.contractors.detail(contractorId),
    queryFn: ({ signal }) => api.get<ContractorDto>(`/contractors/${contractorId}`, { signal }),
  });
}

/** Payload for creating a contractor; `loginPassword` also creates their sign-in. */
export interface NewContractor {
  name: string;
  company: string;
  trade: string;
  email: string;
  phone: string;
  loginPassword?: string;
}

export function useCreateContractor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NewContractor) => api.post<ContractorDto>('/contractors', input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.contractors.all }),
  });
}

export function useUpdateContractor(contractorId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateContractorInput) =>
      api.patch<ContractorDto>(`/contractors/${contractorId}`, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.contractors.all }),
  });
}

// ---- assignments and progress

/** All of one contractor's assignments (up to the API's page maximum of 100). */
export function useContractorAssignments(contractorId: string) {
  return useQuery({
    queryKey: contractorKeys.assignments(contractorId),
    queryFn: ({ signal }) =>
      api.get<Page<AssignmentDto>>(`/contractors/${contractorId}/assignments`, {
        query: { limit: 100 },
        signal,
      }),
  });
}

export function useCreateAssignment(contractorId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateAssignmentInput) =>
      api.post<AssignmentDto>(`/contractors/${contractorId}/assignments`, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.contractors.all }),
  });
}

export function useUpdateAssignment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: UpdateAssignmentInput & { id: string }) =>
      api.patch<AssignmentDto>(`/assignments/${id}`, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.contractors.all }),
  });
}

export const PROGRESS_PAGE_SIZE = 10;

export function useAssignmentProgress(assignmentId: string | undefined, page: number) {
  return useQuery({
    queryKey: contractorKeys.progress(assignmentId ?? 'none', page),
    queryFn: ({ signal }) =>
      api.get<Page<ProgressDto>>(`/assignments/${assignmentId}/progress`, {
        query: { page, limit: PROGRESS_PAGE_SIZE },
        signal,
      }),
    enabled: Boolean(assignmentId),
    placeholderData: keepPreviousData,
  });
}

export function useSubmitProgress(assignmentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SubmitProgressInput) =>
      api.post<ProgressDto>(`/assignments/${assignmentId}/progress`, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.contractors.all }),
  });
}

// ---- projects (names for ids)

export interface ProjectLookup {
  projects: ProjectDto[];
  byId: Map<string, ProjectDto>;
  isLoading: boolean;
}

/**
 * Assignments, invoices and budgets only carry a project id, so screens fetch the project list once
 * (cached for a minute and shared) and look names up from it. The API caps a page at 100 projects.
 */
export function useProjectLookup(): ProjectLookup {
  const query = useQuery({
    queryKey: qk.projects.list({ purpose: 'lookup', limit: 100 }),
    queryFn: ({ signal }) =>
      api.get<Page<ProjectDto>>('/projects', { query: { limit: 100 }, signal }),
    staleTime: 60_000,
  });
  const projects = query.data?.data ?? [];
  const byId = new Map(projects.map((project) => [project.id, project]));
  return { projects, byId, isLoading: query.isLoading };
}

/** "APX-001 · Riverside Tower", or a neutral label while the project list is loading. */
export function projectLabel(project: ProjectDto | undefined): string {
  return project ? `${project.code} · ${project.name}` : 'Project';
}
