import { cloneElement, type ReactElement } from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { DashboardDto, EventType, Page, ProjectDto } from '@site/shared';
import { formatCurrency } from '@/lib/format';
import {
  errorResponse,
  jsonResponse,
  makeSocketValue,
  makeUser,
  mockFetch,
  renderWithProviders,
} from '@/test/utils';
import DashboardPage from './DashboardPage';

// Recharts measures its parent, which has no size in jsdom, so give every chart a fixed one.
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

const PROJECT_A = 'a'.repeat(24);
const PROJECT_B = 'b'.repeat(24);

const dashboard: DashboardDto = {
  projectId: null,
  totals: {
    projects: 7,
    activeSites: 5,
    contractors: 11,
    pendingTasks: 23,
    delayedMilestones: 2,
    pendingMaterialRequests: 4,
    estimatedBudget: 25_000_000,
    actualExpenses: 12_500_000,
    overallProgress: 64,
  },
  charts: {
    tasksByStatus: [
      { status: 'TODO', count: 10 },
      { status: 'IN_PROGRESS', count: 8 },
      { status: 'REVIEW', count: 5 },
      { status: 'DONE', count: 40 },
    ],
    budgetByProject: [
      {
        projectId: PROJECT_A,
        code: 'APX-001',
        name: 'Riverside Tower',
        budget: 1000,
        actual: 1200,
      },
    ],
    expensesByCategory: [
      { category: 'LABOUR', amount: 700 },
      { category: 'MATERIAL', amount: 500 },
    ],
    progressByProject: [
      {
        projectId: PROJECT_A,
        code: 'APX-001',
        name: 'Riverside Tower',
        progress: 64,
        doneTasks: 40,
        totalTasks: 63,
      },
    ],
  },
};

/** The same payload as a site engineer receives it: money is null and the money charts are empty. */
const withoutMoney: DashboardDto = {
  ...dashboard,
  totals: { ...dashboard.totals, estimatedBudget: null, actualExpenses: null },
  charts: { ...dashboard.charts, budgetByProject: [], expensesByCategory: [] },
};

const project = (id: string, code: string, name: string): ProjectDto => ({
  id,
  code,
  name,
  description: '',
  location: { address: '', city: 'Pune' },
  startDate: '2026-01-01T00:00:00.000Z',
  expectedEndDate: '2026-12-31T00:00:00.000Z',
  status: 'ACTIVE',
  team: [],
  version: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
});

const projectPage: Page<ProjectDto> = {
  data: [
    project(PROJECT_A, 'APX-001', 'Riverside Tower'),
    project(PROJECT_B, 'APX-002', 'Harbour Mall'),
  ],
  page: 1,
  limit: 100,
  total: 2,
  totalPages: 1,
};

/** Answers /dashboard with `respond()` and /projects with the project page. */
function mockApi(respond: (url: string) => Response = () => jsonResponse(dashboard)) {
  return mockFetch((url) =>
    url.includes('/api/v1/projects') ? jsonResponse(projectPage) : respond(url),
  );
}

const dashboardCalls = (fetchMock: ReturnType<typeof mockApi>) =>
  fetchMock.mock.calls.map(([url]) => String(url)).filter((url) => url.includes('/dashboard'));

describe('DashboardPage', () => {
  it('shows the numbers from the API in the key figures', async () => {
    mockApi();
    renderWithProviders(<DashboardPage />, { user: makeUser('PROJECT_MANAGER') });

    const figures = within(await screen.findByRole('region', { name: 'Key figures' }));
    const card = (label: string) => figures.getByText(label).closest('div')!.parentElement!;
    expect(card('Projects')).toHaveTextContent('7');
    expect(card('Active sites')).toHaveTextContent('5');
    expect(card('Contractors')).toHaveTextContent('11');
    expect(card('Pending tasks')).toHaveTextContent('23');
    expect(card('Delayed milestones')).toHaveTextContent('2');
    expect(card('Pending material requests')).toHaveTextContent('4');
    expect(card('Estimated budget')).toHaveTextContent(
      formatCurrency(25_000_000, { compact: true }),
    );
    expect(card('Actual expenses')).toHaveTextContent('50% of budget used');
    expect(figures.getByRole('progressbar', { name: 'Overall progress' })).toHaveAttribute(
      'aria-valuenow',
      '64',
    );
    // Each chart carries a text alternative with the same numbers.
    expect(
      screen.getByRole('table', { name: 'Budget against actual spend for each project' }),
    ).toHaveTextContent('120%');
  });

  it('hides money figures and money charts when the API sends no budget numbers', async () => {
    mockApi(() => jsonResponse(withoutMoney));
    renderWithProviders(<DashboardPage />, { user: makeUser('SITE_ENGINEER') });

    expect(await screen.findByText('Pending tasks')).toBeInTheDocument();
    expect(screen.queryByText('Estimated budget')).not.toBeInTheDocument();
    expect(screen.queryByText('Actual expenses')).not.toBeInTheDocument();
    expect(screen.queryByText('Budget vs actual')).not.toBeInTheDocument();
    expect(screen.queryByText('Expenses by category')).not.toBeInTheDocument();
    expect(screen.getByText('Tasks by status')).toBeInTheDocument();
    expect(screen.getByText('Progress by project')).toBeInTheDocument();
  });

  it('sends the chosen project to the API', async () => {
    const fetchMock = mockApi();
    renderWithProviders(<DashboardPage />, { user: makeUser('PROJECT_MANAGER') });
    await screen.findByRole('region', { name: 'Key figures' });
    expect(dashboardCalls(fetchMock)[0]).toBe('/api/v1/dashboard');

    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Project' }),
      await screen.findByRole('option', { name: /Harbour Mall/ }),
    );

    await waitFor(() =>
      expect(dashboardCalls(fetchMock)).toContain(`/api/v1/dashboard?projectId=${PROJECT_B}`),
    );
  });

  it('shows an error with a retry that loads the dashboard', async () => {
    let failing = true;
    mockApi(() =>
      failing ? errorResponse(500, 'INTERNAL', 'Database is down') : jsonResponse(dashboard),
    );
    renderWithProviders(<DashboardPage />, { user: makeUser('PROJECT_MANAGER') });

    expect(await screen.findByRole('alert')).toHaveTextContent('Database is down');

    failing = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('region', { name: 'Key figures' })).toBeInTheDocument();
  });

  it('refetches about a second after a task event', async () => {
    const handlers = new Map<EventType, () => void>();
    const socket = makeSocketValue({
      subscribe: vi.fn((type: EventType, handler: () => void) => {
        handlers.set(type, handler);
        return () => undefined;
      }) as never,
    });
    const fetchMock = mockApi();
    renderWithProviders(<DashboardPage />, { user: makeUser('PROJECT_MANAGER'), socket });
    await screen.findByRole('region', { name: 'Key figures' });
    expect(dashboardCalls(fetchMock)).toHaveLength(1);

    // Two events in a burst cause one refetch, not two.
    handlers.get('task.moved')?.();
    handlers.get('task.updated')?.();
    expect(dashboardCalls(fetchMock)).toHaveLength(1);

    await waitFor(() => expect(dashboardCalls(fetchMock)).toHaveLength(2), { timeout: 3000 });
  });
});
