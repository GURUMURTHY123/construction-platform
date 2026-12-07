import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AssignmentDto,
  ContractorDto,
  CreateInvoiceInput,
  InvoiceDto,
  InvoiceStatus,
  InvoiceSummaryDto,
  Page,
  UpdateInvoiceInput,
} from '@site/shared';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';

export interface InvoiceFilters {
  status?: InvoiceStatus;
  projectId?: string;
  contractorId?: string;
  sort?: string;
  page: number;
  limit: number;
}

export function useInvoiceList(filters: InvoiceFilters, enabled = true) {
  return useQuery({
    queryKey: qk.invoices.list({ ...filters }),
    queryFn: ({ signal }) =>
      api.get<Page<InvoiceDto>>('/invoices', { query: { ...filters }, signal }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** Count and total per status (the board's column headers), with the same filters as the list. */
export function useInvoiceSummary(filters: { projectId?: string; contractorId?: string }) {
  return useQuery({
    queryKey: [...qk.invoices.all, 'summary', filters] as const,
    queryFn: ({ signal }) =>
      api.get<InvoiceSummaryDto>('/invoices/summary', { query: { ...filters }, signal }),
    placeholderData: keepPreviousData,
  });
}

/**
 * A contractor's assignments that can still take invoices. The API already limits the list to the
 * signed-in contractor's own work, so no contractor id is sent.
 */
export function useMyActiveAssignments(enabled = true) {
  return useQuery({
    queryKey: [...qk.contractors.all, 'assignments', 'mine-active'] as const,
    queryFn: ({ signal }) =>
      api.get<Page<AssignmentDto>>('/assignments', {
        query: { status: 'ACTIVE', limit: 100 },
        signal,
      }),
    enabled,
  });
}

/** Contractor names for the staff filter dropdown (first 100, alphabetical). */
export function useContractorOptions(enabled: boolean) {
  return useQuery({
    queryKey: qk.contractors.list({ purpose: 'options', limit: 100 }),
    queryFn: ({ signal }) =>
      api.get<Page<ContractorDto>>('/contractors', {
        query: { limit: 100, sort: 'name:asc' },
        signal,
      }),
    enabled,
    staleTime: 60_000,
  });
}

/**
 * Invoice changes ripple outward: the assignment's invoiced/remaining figures move, the approval
 * inbox gains or loses an item, and paying books an expense. Refresh each of those caches.
 */
function useInvalidateInvoiceData() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: qk.invoices.all }),
      queryClient.invalidateQueries({ queryKey: qk.contractors.all }),
      queryClient.invalidateQueries({ queryKey: qk.approvals.all }),
      queryClient.invalidateQueries({ queryKey: qk.budgets.all }),
    ]);
}

export function useCreateInvoice() {
  const invalidate = useInvalidateInvoiceData();
  return useMutation({
    mutationFn: (input: CreateInvoiceInput) => api.post<InvoiceDto>('/invoices', input),
    onSuccess: invalidate,
  });
}

export function useUpdateInvoice(invoiceId: string) {
  const invalidate = useInvalidateInvoiceData();
  return useMutation({
    mutationFn: (input: UpdateInvoiceInput) =>
      api.patch<InvoiceDto>(`/invoices/${invoiceId}`, input),
    onSuccess: invalidate,
  });
}

export function useSubmitInvoice() {
  const invalidate = useInvalidateInvoiceData();
  return useMutation({
    mutationFn: (invoiceId: string) => api.post<InvoiceDto>(`/invoices/${invoiceId}/submit`),
    onSuccess: invalidate,
  });
}

export function useWithdrawInvoice() {
  const invalidate = useInvalidateInvoiceData();
  return useMutation({
    mutationFn: (invoiceId: string) => api.post<InvoiceDto>(`/invoices/${invoiceId}/withdraw`),
    onSuccess: invalidate,
  });
}

export function useDeleteInvoice() {
  const invalidate = useInvalidateInvoiceData();
  return useMutation({
    mutationFn: (invoiceId: string) => api.delete<void>(`/invoices/${invoiceId}`),
    onSuccess: invalidate,
  });
}

export function usePayInvoice() {
  const invalidate = useInvalidateInvoiceData();
  return useMutation({
    mutationFn: (invoiceId: string) => api.post<InvoiceDto>(`/invoices/${invoiceId}/pay`),
    // Also refresh after a failure: a 409 usually means someone else already changed the invoice.
    onSettled: invalidate,
  });
}
