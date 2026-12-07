import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { errorResponse, makeUser, renderWithProviders } from '@/test/utils';
import ContractorDetailPage from './ContractorDetailPage';
import {
  createRealtimeHarness,
  makeAssignment,
  makeContractor,
  makeInvoice,
  makeProgress,
  makeProject,
  mockApi,
  oid,
  ok,
  page,
} from '@/test/contractor-fixtures';

const CONTRACTOR_URL = `/api/v1/contractors/${oid(101)}`;
const ASSIGNMENTS_URL = `${CONTRACTOR_URL}/assignments`;
const ASSIGNMENT_URL = `/api/v1/assignments/${oid(301)}`;
const PROGRESS_URL = `${ASSIGNMENT_URL}/progress`;

const contractor = makeContractor();
const assignment = makeAssignment();
const project = makeProject();
const secondProject = makeProject({ id: oid(202), code: 'APX-002', name: 'Harbour Mall' });
const closedProject = makeProject({
  id: oid(203),
  code: 'APX-003',
  name: 'Old Depot',
  status: 'COMPLETED',
});

function defaultRoutes(extra: Parameters<typeof mockApi>[0] = {}) {
  return {
    [`GET ${CONTRACTOR_URL}`]: ok(contractor),
    [`GET ${ASSIGNMENTS_URL}`]: ok(page([assignment])),
    'GET /api/v1/projects': ok(page([project, secondProject, closedProject])),
    [`GET ${PROGRESS_URL}`]: ok(page([makeProgress()])),
    'GET /api/v1/invoices': ok(page([makeInvoice()])),
    ...extra,
  };
}

function renderDetail(
  options: {
    user?: ReturnType<typeof makeUser>;
    route?: string;
    socket?: ReturnType<typeof createRealtimeHarness>['socket'];
  } = {},
) {
  return renderWithProviders(
    <Routes>
      <Route path="/contractors/:contractorId" element={<ContractorDetailPage />} />
    </Routes>,
    {
      route: options.route ?? `/contractors/${oid(101)}`,
      user: options.user ?? makeUser('PROJECT_MANAGER'),
      socket: options.socket,
    },
  );
}

describe('Progress tab', () => {
  const contractorUser = () => makeUser('CONTRACTOR', { contractorId: oid(101) });
  const progressRoute = `/contractors/${oid(101)}?tab=progress`;

  it('lets only the contractor report progress; staff see the history read-only', async () => {
    mockApi(defaultRoutes());
    const staff = renderDetail({ route: progressRoute });
    expect(await screen.findByText('Conduits laid on floors 1 and 2')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /submit progress/i })).not.toBeInTheDocument();
    staff.unmount();

    renderDetail({ user: contractorUser(), route: progressRoute });
    expect(await screen.findByRole('button', { name: /submit progress/i })).toBeInTheDocument();
  });

  it('quotes the server figure when progress would go down', async () => {
    mockApi(
      defaultRoutes({
        [`POST ${PROGRESS_URL}`]: () =>
          errorResponse(422, 'PROGRESS_REGRESSION', 'raw', { current: 50 }),
      }),
    );
    renderDetail({ user: contractorUser(), route: progressRoute });
    const percent = await screen.findByRole('spinbutton');
    await userEvent.clear(percent);
    await userEvent.type(percent, '40');
    await userEvent.type(screen.getByLabelText(/^Notes/), 'Rework needed');
    await userEvent.click(screen.getByRole('button', { name: /submit progress/i }));

    expect(
      await screen.findByText('You already reported 50%; report the same or a higher figure.'),
    ).toBeInTheDocument();
  });
});
