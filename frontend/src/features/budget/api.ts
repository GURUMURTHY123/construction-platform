import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  BudgetSummaryDto,
  CreateExpenseInput,
  ExpenseDto,
  Page,
  ProjectBudgetDto,
} from '@site/shared';
import { api } from '@/lib/api';
import { qk } from '@/lib/query-keys';

export const EXPENSE_PAGE_SIZE = 8;

/** Paged, optionally "over budget only", rows for the projects table. */
export function useBudgetOverview(params: { page: number; limit: number; overBudget: boolean }) {
  const query = {
    page: params.page,
    limit: params.limit,
    // The API only understands overBudget=true; leaving it out means "all projects".
    overBudget: params.overBudget ? 'true' : undefined,
  };
  return useQuery({
    queryKey: qk.budgets.list({ ...params }),
    queryFn: ({ signal }) => api.get<Page<ProjectBudgetDto>>('/budget/projects', { query, signal }),
    placeholderData: keepPreviousData,
  });
}

/**
 * Every project's budget row, fetched page by page (the API caps a page at 100). The spend chart ranks
 * ALL projects and the detail drawer opens any of them, so they cannot use the paged table's data.
 * The KPI cards use the much smaller `/budget/summary` instead. An organization has tens of projects,
 * so this stays cheap; with thousands, the chart would get its own "top N by spend" endpoint.
 */
export function useAllProjectBudgets() {
  return useQuery({
    queryKey: qk.budgets.list({ scope: 'all' }),
    queryFn: async ({ signal }) => {
      const fetchPage = (page: number) =>
        api.get<Page<ProjectBudgetDto>>('/budget/projects', {
          query: { page, limit: 100 },
          signal,
        });
      const first = await fetchPage(1);
      const rest = await Promise.all(
        Array.from({ length: Math.max(0, first.totalPages - 1) }, (_, index) =>
          fetchPage(index + 2),
        ),
      );
      return [first, ...rest].flatMap((page) => page.data);
    },
  });
}

export function useProjectBudget(projectId: string) {
  return useQuery({
    queryKey: qk.budgets.detail(projectId),
    queryFn: ({ signal }) => api.get<ProjectBudgetDto>(`/budget/projects/${projectId}`, { signal }),
  });
}

export function useExpenses(projectId: string, page: number) {
  return useQuery({
    queryKey: [...qk.budgets.all, 'expenses', projectId, page] as const,
    queryFn: ({ signal }) =>
      api.get<Page<ExpenseDto>>('/expenses', {
        query: { projectId, page, limit: EXPENSE_PAGE_SIZE },
        signal,
      }),
    placeholderData: keepPreviousData,
  });
}

export function useCreateExpense() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateExpenseInput) => api.post<ExpenseDto>('/expenses', input),
    // A new expense changes the project's totals, the table, the KPIs and the expense list.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.budgets.all }),
  });
}

export function useBudgetSummary() {
  return useQuery({
    queryKey: [...qk.budgets.all, 'summary'] as const,
    queryFn: ({ signal }) => api.get<BudgetSummaryDto>('/budget/summary', { signal }),
  });
}
