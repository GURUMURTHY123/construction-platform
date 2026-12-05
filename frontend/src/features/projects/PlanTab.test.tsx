import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { MilestoneDto, PhaseDto, ProjectDto } from '@site/shared';
import {
  errorResponse,
  jsonResponse,
  makeUser,
  mockFetch,
  renderWithProviders,
} from '@/test/utils';
import { PlanTab } from './components/PlanTab';
import { ids, makeMilestone, makePhase, makeProject } from './test-fixtures';

interface PlanSetup {
  phases?: PhaseDto[];
  milestones?: MilestoneDto[];
  project?: ProjectDto;
  /** Responses for write requests, keyed "METHOD /path". Return undefined for the default success. */
  writes?: Record<string, (body: Record<string, unknown> | undefined) => Response>;
}

interface Recorded {
  method: string;
  path: string;
  body?: Record<string, unknown>;
}

function setup(options: PlanSetup = {}) {
  let milestones = options.milestones ?? [
    makeMilestone({
      status: 'COMPLETED',
      completedAt: '2026-02-10T09:00:00.000Z',
      name: 'Site cleared',
      dueDate: '2026-02-01T00:00:00.000Z',
    }),
    makeMilestone({ id: ids.milestone2, name: 'Excavation done' }),
  ];
  const phases = options.phases ?? [
    makePhase(),
    makePhase({
      id: ids.phase2,
      name: 'Structure',
      order: 2,
      startDate: '2026-04-01T00:00:00.000Z',
      endDate: '2026-09-30T00:00:00.000Z',
    }),
  ];
  const requests: Recorded[] = [];
  mockFetch((url, init) => {
    const method = init.method ?? 'GET';
    const path = new URL(url, 'http://test').pathname.replace('/api/v1', '');
    const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
    requests.push({ method, path, body });

    const write = options.writes?.[`${method} ${path}`];
    if (write) return write(body);
    if (method === 'GET' && path.endsWith('/phases')) return jsonResponse(phases);
    if (method === 'GET' && path.endsWith('/milestones')) return jsonResponse(milestones);
    if (method === 'POST' && path.endsWith('/request-completion')) {
      const id = path.split('/')[2];
      milestones = milestones.map((m) => (m.id === id ? { ...m, status: 'READY_FOR_REVIEW' } : m));
      return jsonResponse(milestones.find((m) => m.id === id));
    }
    if (method === 'POST') return jsonResponse({ id: ids.phase1 }, 201);
    if (method === 'PATCH') return jsonResponse({ id: ids.phase1 });
    if (method === 'DELETE') return new Response(null, { status: 204 });
    return errorResponse(404, 'NOT_FOUND', 'unexpected request');
  });
  return { requests, writes: () => requests.filter((r) => r.method !== 'GET') };
}

function renderPlan(
  options: PlanSetup = {},
  role: Parameters<typeof makeUser>[0] = 'PROJECT_MANAGER',
) {
  const api = setup(options);
  const project = options.project ?? makeProject();
  renderWithProviders(<PlanTab project={project} />, { user: makeUser(role) });
  return api;
}

describe('PlanTab display', () => {
  it('shows phases in order with date range, milestone count, progress and statuses', async () => {
    renderPlan();

    const foundation = (await screen.findByRole('heading', { name: 'Foundation' })).closest(
      'section, div.rounded-card',
    ) as HTMLElement;
    expect(within(foundation).getByText(/1 Jan 2026 – 31 Mar 2026/)).toBeInTheDocument();
    expect(within(foundation).getByText(/2 milestones/)).toBeInTheDocument();
    expect(
      within(foundation).getByRole('progressbar', { name: 'Foundation progress' }),
    ).toHaveAttribute('aria-valuenow', '1');
    expect(within(foundation).getByText('1 of 2 completed')).toBeInTheDocument();
    expect(within(foundation).getByText('Completed')).toBeInTheDocument();
    expect(within(foundation).getByText('Pending')).toBeInTheDocument();

    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(['Foundation', 'Structure']);
    expect(screen.getByText('No milestones in this phase yet.')).toBeInTheDocument();
  });

  it('highlights overdue milestones but not completed ones, and shows the completion date', async () => {
    renderPlan({
      milestones: [
        makeMilestone({
          id: ids.milestone1,
          name: 'Old and open',
          dueDate: '2020-01-10T00:00:00.000Z',
        }),
        makeMilestone({
          id: ids.milestone2,
          name: 'Old but done',
          dueDate: '2020-01-10T00:00:00.000Z',
          status: 'COMPLETED',
          completedAt: '2020-01-09T10:00:00.000Z',
        }),
        makeMilestone({ id: ids.milestone3, name: 'Future', dueDate: '2099-01-10T00:00:00.000Z' }),
      ],
    });

    const open = (await screen.findByText('Old and open')).closest('li')!;
    expect(within(open).getByText('Overdue')).toBeInTheDocument();
    expect(within(open).getByText(/Due 10 Jan 2020/).parentElement).toHaveClass('text-danger-ink');

    const done = screen.getByText('Old but done').closest('li')!;
    expect(within(done).queryByText('Overdue')).not.toBeInTheDocument();
    expect(within(done).getByText(/Completed 9 Jan 2020/)).toBeInTheDocument();

    expect(
      within(screen.getByText('Future').closest('li')!).queryByText('Overdue'),
    ).not.toBeInTheDocument();
  });

  it('shows an empty plan with a call to action for managers', async () => {
    renderPlan({ phases: [], milestones: [] });

    expect(await screen.findByText('No plan yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add the first phase' })).toBeInTheDocument();
  });

  it('shows an empty plan without actions for read-only roles', async () => {
    renderPlan({ phases: [], milestones: [] }, 'SITE_ENGINEER');

    expect(await screen.findByText('No plan yet')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add the first phase' })).not.toBeInTheDocument();
  });

  it('shows an error with retry', async () => {
    let fail = true;
    mockFetch((url) => {
      if (fail) return errorResponse(500, 'INTERNAL_ERROR', 'x');
      return jsonResponse(url.endsWith('/phases') ? [makePhase()] : []);
    });
    renderWithProviders(<PlanTab project={makeProject()} />, { user: makeUser('PROJECT_MANAGER') });

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the plan');
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Foundation' })).toBeInTheDocument();
  });

  it('hides edit controls for read-only roles but lets engineers request completion', async () => {
    renderPlan({}, 'SITE_ENGINEER');

    await screen.findByRole('heading', { name: 'Foundation' });
    expect(
      screen.queryByRole('button', { name: /Add phase|Edit phase|Delete phase/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Edit milestone|Delete milestone|Add milestone/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Request completion of Excavation done' }),
    ).toBeInTheDocument();
  });

  it('is read-only for a closed project', async () => {
    renderPlan({ project: makeProject({ status: 'COMPLETED' }) });

    await screen.findByRole('heading', { name: 'Foundation' });
    expect(screen.queryByRole('button', { name: /Add phase|Edit phase/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Request completion/ })).not.toBeInTheDocument();
    expect(
      screen.getByText('This project is closed, so its plan is read-only.'),
    ).toBeInTheDocument();
  });

  it('only allows editing pending milestones', async () => {
    renderPlan();

    await screen.findByRole('heading', { name: 'Foundation' });
    expect(
      screen.getByRole('button', { name: 'Edit milestone Excavation done' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Edit milestone Site cleared' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Request completion of Site cleared' }),
    ).not.toBeInTheDocument();
  });
});

describe('PlanTab phases', () => {
  it('validates, then posts a new phase and refreshes the plan', async () => {
    const { writes, requests } = renderPlan();
    await userEvent.click(await screen.findByRole('button', { name: 'Add phase' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add phase' });

    await userEvent.click(within(dialog).getByRole('button', { name: 'Add phase' }));
    expect(await within(dialog).findByText('Name is required')).toBeInTheDocument();
    expect(writes()).toHaveLength(0);

    await userEvent.type(within(dialog).getByLabelText(/^Name/), 'Finishing');
    await userEvent.type(within(dialog).getByLabelText(/^Start date/), '2026-10-01');
    await userEvent.type(within(dialog).getByLabelText(/^End date/), '2026-09-01');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add phase' }));
    expect(
      await within(dialog).findByText('End date must be on or after the start date'),
    ).toBeInTheDocument();

    const phaseGetsBefore = requests.filter(
      (r) => r.method === 'GET' && r.path.endsWith('/phases'),
    ).length;
    await userEvent.clear(within(dialog).getByLabelText(/^End date/));
    await userEvent.type(within(dialog).getByLabelText(/^End date/), '2026-11-30');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add phase' }));

    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      method: 'POST',
      path: `/projects/${ids.project}/phases`,
      body: {
        name: 'Finishing',
        startDate: '2026-10-01T00:00:00.000Z',
        endDate: '2026-11-30T00:00:00.000Z',
      },
    });
    expect(await screen.findByText('Phase added')).toBeInTheDocument();
    await waitFor(() =>
      expect(requests.filter((r) => r.method === 'GET' && r.path.endsWith('/phases')).length).toBe(
        phaseGetsBefore + 1,
      ),
    );
  });

  it('explains OUTSIDE_PROJECT_DATES with the project dates', async () => {
    renderPlan({
      writes: {
        [`POST /projects/${ids.project}/phases`]: () =>
          errorResponse(422, 'OUTSIDE_PROJECT_DATES', 'raw', {
            projectStart: '2026-01-01T00:00:00.000Z',
            projectEnd: '2026-12-31T00:00:00.000Z',
          }),
      },
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Add phase' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add phase' });
    await userEvent.type(within(dialog).getByLabelText(/^Name/), 'Landscaping');
    await userEvent.type(within(dialog).getByLabelText(/^Start date/), '2027-01-01');
    await userEvent.type(within(dialog).getByLabelText(/^End date/), '2027-02-01');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add phase' }));

    expect(
      await within(dialog).findByText(
        'Phase dates must fall within the project dates (1 Jan 2026 – 31 Dec 2026).',
      ),
    ).toBeInTheDocument();
  });

  it('edits a phase with PATCH', async () => {
    const { writes } = renderPlan();
    await userEvent.click(await screen.findByRole('button', { name: 'Edit phase Foundation' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit phase' });
    expect(within(dialog).getByLabelText(/^Name/)).toHaveValue('Foundation');

    await userEvent.clear(within(dialog).getByLabelText(/^Name/));
    await userEvent.type(within(dialog).getByLabelText(/^Name/), 'Groundwork');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save phase' }));

    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      method: 'PATCH',
      path: `/phases/${ids.phase1}`,
      body: { name: 'Groundwork' },
    });
    expect(await screen.findByText('Phase updated')).toBeInTheDocument();
  });

  it('confirms before deleting a phase', async () => {
    const { writes } = renderPlan();
    await userEvent.click(await screen.findByRole('button', { name: 'Delete phase Structure' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete phase "Structure"?' });
    expect(writes()).toHaveLength(0);

    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));

    await waitFor(() =>
      expect(writes()).toEqual([
        { method: 'DELETE', path: `/phases/${ids.phase2}`, body: undefined },
      ]),
    );
    expect(await screen.findByText('Phase deleted')).toBeInTheDocument();
  });

  it('explains PHASE_HAS_MILESTONES when deleting a phase that still has milestones', async () => {
    renderPlan({
      writes: {
        [`DELETE /phases/${ids.phase1}`]: () => errorResponse(409, 'PHASE_HAS_MILESTONES', 'raw'),
      },
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Delete phase Foundation' }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }),
    );

    expect(
      await screen.findByText('This phase still has milestones. Move or delete them first.'),
    ).toBeInTheDocument();
  });
});

describe('PlanTab milestones', () => {
  it('adds a milestone to the chosen phase', async () => {
    const { writes } = renderPlan();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Add milestone to Structure' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Add milestone' });
    expect(within(dialog).getByLabelText(/^Phase/)).toHaveValue(ids.phase2);

    await userEvent.type(within(dialog).getByLabelText(/^Name/), 'Slab poured');
    await userEvent.type(within(dialog).getByLabelText(/^Due date/), '2026-06-15');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add milestone' }));

    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      method: 'POST',
      path: `/projects/${ids.project}/milestones`,
      body: { phaseId: ids.phase2, name: 'Slab poured', dueDate: '2026-06-15T00:00:00.000Z' },
    });
    expect(await screen.findByText('Milestone added')).toBeInTheDocument();
  });

  it('shows required-field messages for a milestone', async () => {
    const { writes } = renderPlan();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Add milestone to Foundation' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Add milestone' });

    await userEvent.click(within(dialog).getByRole('button', { name: 'Add milestone' }));

    expect(await within(dialog).findByText('Name is required')).toBeInTheDocument();
    expect(within(dialog).getByText('Due date is required')).toBeInTheDocument();
    expect(writes()).toHaveLength(0);
  });

  it.each([
    ['MILESTONE_OUTSIDE_PROJECT', 'The due date must fall within the project dates.'],
    [
      'PHASE_NOT_IN_PROJECT',
      'That phase does not belong to this project. Refresh the page and try again.',
    ],
    [
      'MILESTONE_LOCKED',
      'Only pending milestones can be changed. This one is already in review or done.',
    ],
  ])('maps %s to a readable message', async (code, message) => {
    renderPlan({
      writes: { [`PATCH /milestones/${ids.milestone2}`]: () => errorResponse(422, code, 'raw') },
    });
    await userEvent.click(
      await screen.findByRole('button', { name: 'Edit milestone Excavation done' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Edit milestone' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save milestone' }));

    expect(await within(dialog).findByText(message)).toBeInTheDocument();
  });

  it('deletes a pending milestone after confirmation', async () => {
    const { writes } = renderPlan();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Delete milestone Excavation done' }),
    );
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }),
    );

    await waitFor(() =>
      expect(writes()).toEqual([
        { method: 'DELETE', path: `/milestones/${ids.milestone2}`, body: undefined },
      ]),
    );
    expect(await screen.findByText('Milestone deleted')).toBeInTheDocument();
  });
});

describe('PlanTab request completion', () => {
  it('posts without a body, toasts and shows the milestone as ready for review', async () => {
    const { writes } = renderPlan();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Request completion of Excavation done' }),
    );

    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toEqual({
      method: 'POST',
      path: `/milestones/${ids.milestone2}/request-completion`,
      body: undefined,
    });
    expect(await screen.findByText('Sent for approval')).toBeInTheDocument();
    const row = screen.getByText('Excavation done').closest('li')!;
    await waitFor(() => expect(within(row).getByText('Ready for review')).toBeInTheDocument());
    expect(
      within(row).queryByRole('button', { name: /Request completion/ }),
    ).not.toBeInTheDocument();
  });

  it('explains TASKS_INCOMPLETE', async () => {
    renderPlan({
      writes: {
        [`POST /milestones/${ids.milestone2}/request-completion`]: () =>
          errorResponse(422, 'TASKS_INCOMPLETE', 'raw'),
      },
    });
    await userEvent.click(
      await screen.findByRole('button', { name: 'Request completion of Excavation done' }),
    );

    expect(
      await screen.findByText(
        'Every task linked to this milestone must be Done before you can request completion.',
      ),
    ).toBeInTheDocument();
  });

  it('falls back to a generic message for a 404', async () => {
    renderPlan({
      writes: {
        [`POST /milestones/${ids.milestone2}/request-completion`]: () =>
          errorResponse(404, 'NOT_FOUND', 'Milestone not found'),
      },
    });
    await userEvent.click(
      await screen.findByRole('button', { name: 'Request completion of Excavation done' }),
    );

    expect(
      await screen.findByText('This milestone no longer exists. Refresh the page.'),
    ).toBeInTheDocument();
  });
});
