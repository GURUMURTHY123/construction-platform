import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { cloneElement, type ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { ProjectBudgetDto } from '@site/shared';
import { makeUser, renderWithProviders } from '@/test/utils';
import { mockApi, page } from '@/features/contractors/test-helpers';
import BudgetPage from './BudgetPage';

// Recharts measures its parent, which has no size in jsdom, so give the chart a fixed one.
vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>();
  return {
    ...actual,
    ResponsiveContainer: ({
      children,
    }: {
      children: ReactElement<{ width?: number; height?: number }>;
    }) => <div>{cloneElement(children, { width: 600, height: 300 })}</div>,
  };
});

const byCategory = { LABOUR: 0, MATERIAL: 0, EQUIPMENT: 0, SUBCONTRACTOR: 0, OTHER: 0 };
const healthy: ProjectBudgetDto = {
  projectId: 'a'.repeat(24),
  projectCode: 'APX-001',
  projectName: 'Riverside Tower',
  budget: 10000,
  actual: 2000,
  remaining: 8000,
  utilization: 0.2,
  overBudget: false,
  byCategory: { ...byCategory, LABOUR: 2000 },
};
const over: ProjectBudgetDto = {
  projectId: 'b'.repeat(24),
  projectCode: 'APX-002',
  projectName: 'Harbour Mall',
  budget: 5000,
  actual: 6000,
  remaining: -1000,
  utilization: 1.2,
  overBudget: true,
  byCategory: { ...byCategory, MATERIAL: 6000 },
};

describe('BudgetPage', () => {
  it('highlights an over-budget project and can filter to over-budget only', async () => {
    const api = mockApi({
      'GET /api/v1/budget/projects': ({ url }) =>
        Response.json(
          url.searchParams.get('overBudget') === 'true' ? page([over]) : page([healthy, over]),
        ),
    });
    renderWithProviders(<BudgetPage />, { route: '/budget', user: makeUser('PROJECT_MANAGER') });

    const projects = within(await screen.findByRole('region', { name: 'Project budgets' }));
    const overRow = (await projects.findByText('APX-002')).closest('tr')!;
    expect(overRow).toHaveTextContent('Over budget');
    expect(overRow).toHaveTextContent('120%');
    const healthyRow = projects.getByText('APX-001').closest('tr')!;
    expect(healthyRow).not.toHaveTextContent('Over budget');

    await userEvent.click(screen.getByRole('checkbox', { name: /over budget only/i }));
    await waitFor(() =>
      expect(
        api
          .to('GET', '/api/v1/budget/projects')
          .some((c) => c.url.searchParams.get('overBudget') === 'true'),
      ).toBe(true),
    );
    // The chart's accessible table still describes the top spenders.
    expect(screen.getByRole('table', { name: /spend by category/i })).toBeInTheDocument();
  });
});
