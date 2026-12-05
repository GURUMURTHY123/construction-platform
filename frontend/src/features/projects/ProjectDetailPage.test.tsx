import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { SYSTEM_ROLE_PERMISSIONS, type ProjectDto } from '@site/shared';
import { errorResponse, jsonResponse, makeUser, mockFetch } from '@/test/utils';
import ProjectDetailPage from './ProjectDetailPage';
import {
  ids,
  makeMember,
  makeMilestone,
  makePage,
  makePhase,
  makeProject,
  makeUserDto,
  renderAt,
  renderLive,
} from './test-fixtures';

const PATH = '/projects/:projectId';
const ROUTE = `/projects/${ids.project}`;

interface Setup {
  project?: ProjectDto;
  /** Overrides the response of PATCH /projects/:id. */
  patch?: (body: Record<string, unknown>) => Response;
  put?: (body: Record<string, unknown>) => Response;
  projectResponse?: () => Response;
}

/** A fetch mock for everything the detail page requests. Records each request for assertions. */
function setup(options: Setup = {}) {
  const project = options.project ?? makeProject();
  const requests: Array<{ method: string; path: string; body?: Record<string, unknown> }> = [];
  mockFetch((url, init) => {
    const method = init.method ?? 'GET';
    const { pathname } = new URL(url, 'http://test');
    const path = pathname.replace('/api/v1', '');
    const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
    requests.push({ method, path, body });

    if (path === `/projects/${ids.project}` && method === 'GET') {
      return options.projectResponse?.() ?? jsonResponse(project);
    }
    if (path === `/projects/${ids.project}` && method === 'PATCH') {
      return (
        options.patch?.(body!) ??
        jsonResponse({ ...project, ...body, version: project.version + 1 })
      );
    }
    if (path === `/projects/${ids.project}/team` && method === 'PUT') {
      return (
        options.put?.(body!) ??
        jsonResponse({ ...project, team: body!.team, version: project.version + 1 })
      );
    }
    if (path === `/projects/${ids.project}/members`) {
      return jsonResponse([
        makeMember(),
        makeMember({
          userId: ids.user2,
          name: 'Ravi Kumar',
          roleKey: 'SITE_ENGINEER',
          projectRole: 'ENGINEER',
        }),
      ]);
    }
    if (path === `/projects/${ids.project}/phases`) return jsonResponse([makePhase()]);
    if (path === `/projects/${ids.project}/milestones`) {
      return jsonResponse([
        makeMilestone({ status: 'COMPLETED' }),
        makeMilestone({ id: ids.milestone2 }),
      ]);
    }
    if (path === '/users') {
      return jsonResponse(
        makePage([
          makeUserDto(),
          makeUserDto({ id: ids.user2, name: 'Ravi Kumar', roleKey: 'SITE_ENGINEER' }),
          makeUserDto({ id: ids.user3, name: 'Meera Nair', roleKey: 'PROJECT_MANAGER' }),
        ]),
      );
    }
    return errorResponse(404, 'NOT_FOUND', 'unexpected request');
  });
  return {
    requests,
    count: (method: string, path: string) =>
      requests.filter((r) => r.method === method && r.path === path).length,
  };
}

const manager = () => makeUser('PROJECT_MANAGER');

describe('ProjectDetailPage header and states', () => {
  it('shows a skeleton, then the code, name, status, address and dates', async () => {
    setup();
    renderAt(<ProjectDetailPage />, PATH, { route: ROUTE, user: manager() });

    expect(screen.getByRole('status', { name: 'Loading project' })).toBeInTheDocument();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Riverside Tower' }),
    ).toBeInTheDocument();
    expect(screen.getByText('PRJ-001')).toBeInTheDocument();
    expect(screen.getAllByText('Active').length).toBeGreaterThan(0);
    expect(screen.getByText(/12 River Road, Pune/)).toBeInTheDocument();
    expect(screen.getByText('1 Jan 2026 – 31 Dec 2026')).toBeInTheDocument();
  });

  it('says so when the project does not exist or is not accessible', async () => {
    setup({ projectResponse: () => errorResponse(404, 'NOT_FOUND', 'Project not found') });
    renderAt(<ProjectDetailPage />, PATH, { route: ROUTE, user: manager() });

    expect(await screen.findByText('Project not found')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Back to projects/ })).toHaveAttribute(
      'href',
      '/projects',
    );
  });

  it('shows an error with a retry for other failures', async () => {
    let fail = true;
    setup({
      projectResponse: () =>
        fail ? errorResponse(500, 'INTERNAL_ERROR', 'x') : jsonResponse(makeProject()),
    });
    renderAt(<ProjectDetailPage />, PATH, { route: ROUTE, user: manager() });

    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load this project');
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Riverside Tower' })).toBeInTheDocument();
  });
});

describe('ProjectDetailPage tabs', () => {
  it('offers every tab to a manager', async () => {
    setup();
    renderAt(<ProjectDetailPage />, PATH, { route: ROUTE, user: manager() });
    await screen.findByRole('heading', { name: 'Riverside Tower' });

    const names = screen.getAllByRole('tab').map((tab) => tab.textContent);
    expect(names).toEqual([
      'Overview',
      'Plan',
      'Board',
      'Materials',
      'Documents',
      'Budget',
      'Activity',
    ]);
  });

  it('hides tabs the role cannot use (no Budget or Activity for a site engineer)', async () => {
    setup({ project: { ...makeProject(), budget: undefined } });
    renderAt(<ProjectDetailPage />, PATH, { route: ROUTE, user: makeUser('SITE_ENGINEER') });
    await screen.findByRole('heading', { name: 'Riverside Tower' });

    expect(screen.queryByRole('tab', { name: 'Budget' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Activity' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Board' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Documents' })).toBeInTheDocument();
  });

  it('hides Board, Materials and Documents when the module is not viewable', async () => {
    setup();
    const user = makeUser('PROJECT_MANAGER', {
      permissions: {
        ...SYSTEM_ROLE_PERMISSIONS.PROJECT_MANAGER,
        tasks: 'NONE',
        inventory: 'NONE',
        documents: 'NONE',
      },
    });
    renderAt(<ProjectDetailPage />, PATH, { route: ROUTE, user });
    await screen.findByRole('heading', { name: 'Riverside Tower' });

    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Overview',
      'Plan',
      'Budget',
      'Activity',
    ]);
  });

  it('keeps the active tab in the URL and keeps ?task when switching to the board', async () => {
    setup();
    renderAt(<ProjectDetailPage />, PATH, { route: `${ROUTE}?task=abc123`, user: manager() });
    await screen.findByRole('heading', { name: 'Riverside Tower' });

    // A notification link without a tab lands on the board.
    expect(screen.getByRole('tab', { name: 'Board', selected: true })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'Plan' }));
    expect(screen.getByTestId('location')).toHaveTextContent('tab=plan');
    expect(screen.getByTestId('location')).toHaveTextContent('task=abc123');

    await userEvent.click(screen.getByRole('tab', { name: 'Board' }));
    expect(screen.getByTestId('location')).toHaveTextContent('tab=board');
    expect(screen.getByTestId('location')).toHaveTextContent('task=abc123');
  });

  it('opens the tab named in the URL and falls back to Overview for one it cannot use', async () => {
    setup({ project: { ...makeProject(), budget: undefined } });
    renderAt(<ProjectDetailPage />, PATH, {
      route: `${ROUTE}?tab=budget`,
      user: makeUser('SITE_ENGINEER'),
    });
    await screen.findByRole('heading', { name: 'Riverside Tower' });

    expect(screen.getByRole('tab', { name: 'Overview', selected: true })).toBeInTheDocument();
  });
});

describe('ProjectDetailPage overview', () => {
  it('shows the description, key facts with budget, and the team with role badges', async () => {
    setup();
    renderAt(<ProjectDetailPage />, PATH, { route: ROUTE, user: manager() });

    expect(await screen.findByText('A 12 storey residential tower.')).toBeInTheDocument();
    expect(screen.getByText('Budget', { selector: 'dt' })).toBeInTheDocument();
    expect(screen.getByText(/5,00,00,000/)).toBeInTheDocument();
    expect(await screen.findByText('Ravi Kumar')).toBeInTheDocument();
    expect(screen.getByText('Site Engineer')).toBeInTheDocument();
    expect(screen.getByText('Engineer')).toBeInTheDocument();
    expect(screen.getByText('1 of 2 milestones completed')).toBeInTheDocument();
  });

  it('omits the budget fact when the API does not send it', async () => {
    setup({ project: { ...makeProject(), budget: undefined } });
    renderAt(<ProjectDetailPage />, PATH, { route: ROUTE, user: makeUser('SITE_ENGINEER') });

    await screen.findByText('A 12 storey residential tower.');
    expect(screen.queryByText('Budget')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Manage team' })).not.toBeInTheDocument();
  });
});

describe('ProjectDetailPage status control', () => {
  async function openMenu(project: ProjectDto, extra: Setup = {}) {
    const api = setup({ project, ...extra });
    renderAt(<ProjectDetailPage />, PATH, { route: ROUTE, user: manager() });
    await screen.findByRole('heading', { name: project.name });
    return api;
  }

  it('offers only the transitions the backend allows from the current status', async () => {
    await openMenu(makeProject({ status: 'PLANNING' }));
    await userEvent.click(screen.getByRole('button', { name: 'Change status' }));

    const items = within(screen.getByRole('menu'))
      .getAllByRole('menuitem')
      .map((i) => i.textContent);
    expect(items).toEqual(['Active', 'Cancelled']);
  });

  it('offers no status control for a completed project and disables Edit', async () => {
    await openMenu(makeProject({ status: 'COMPLETED' }));

    expect(screen.queryByRole('button', { name: 'Change status' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeDisabled();
  });

  it('hides status and edit controls for roles without projects:FULL', async () => {
    setup();
    renderAt(<ProjectDetailPage />, PATH, { route: ROUTE, user: makeUser('SITE_ENGINEER') });
    await screen.findByRole('heading', { name: 'Riverside Tower' });

    expect(screen.queryByRole('button', { name: 'Change status' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
  });

  it('asks for confirmation, then patches with the current version', async () => {
    const { requests } = await openMenu(makeProject({ status: 'ACTIVE', version: 7 }));
    await userEvent.click(screen.getByRole('button', { name: 'Change status' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'On hold' }));

    const dialog = await screen.findByRole('dialog', { name: 'Move to On hold?' });
    expect(requests.some((r) => r.method === 'PATCH')).toBe(false);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Move to On hold' }));

    await waitFor(() =>
      expect(requests.find((r) => r.method === 'PATCH')?.body).toEqual({
        version: 7,
        status: 'ON_HOLD',
      }),
    );
    expect(await screen.findByText('Project is now on hold')).toBeInTheDocument();
  });

  it('explains MILESTONES_INCOMPLETE when completing a project with open milestones', async () => {
    await openMenu(makeProject({ status: 'ACTIVE' }), {
      patch: () => errorResponse(422, 'MILESTONES_INCOMPLETE', 'raw', { openMilestones: 2 }),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Change status' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Completed' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Move to Completed' }));

    expect(
      await screen.findByText(
        'Finish every milestone before completing this project. 2 are still open.',
      ),
    ).toBeInTheDocument();
  });

  it('explains INVALID_TRANSITION in plain words', async () => {
    await openMenu(makeProject({ status: 'ACTIVE' }), {
      patch: () => errorResponse(422, 'INVALID_TRANSITION', 'raw'),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Change status' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Cancelled' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Move to Cancelled' }));

    expect(
      await screen.findByText('That status change is not allowed from the current status.'),
    ).toBeInTheDocument();
  });
});

describe('ProjectDetailPage edit dialog', () => {
  async function openEdit(options: Setup = {}) {
    const api = setup(options);
    renderAt(<ProjectDetailPage />, PATH, { route: ROUTE, user: manager() });
    await screen.findByRole('heading', { name: 'Riverside Tower' });
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit project' });
    return { ...api, dialog };
  }

  it('is pre-filled, validates with the shared schema and sends the version', async () => {
    const { dialog, requests } = await openEdit();
    const name = within(dialog).getByLabelText(/^Name/);
    expect(name).toHaveValue('Riverside Tower');
    expect(within(dialog).getByLabelText(/^Start date/)).toHaveValue('2026-01-01');

    await userEvent.clear(name);
    await userEvent.type(name, 'Ab');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    expect(
      await within(dialog).findByText('Name must be at least 3 characters'),
    ).toBeInTheDocument();
    expect(requests.some((r) => r.method === 'PATCH')).toBe(false);

    await userEvent.clear(name);
    await userEvent.type(name, 'Riverside Tower II');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(requests.some((r) => r.method === 'PATCH')).toBe(true));
    const patch = requests.find((r) => r.method === 'PATCH')!;
    expect(patch.body).toMatchObject({
      version: 3,
      name: 'Riverside Tower II',
      location: { address: '12 River Road', city: 'Pune' },
      budget: 50_000_000,
    });
    expect(await screen.findByText('Project updated')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Edit project' })).not.toBeInTheDocument();
  });

  it('does not show or send a budget the user cannot see', async () => {
    const { dialog, requests } = await openEdit({
      project: { ...makeProject(), budget: undefined },
    });
    expect(within(dialog).queryByLabelText(/^Budget/)).not.toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(requests.some((r) => r.method === 'PATCH')).toBe(true));
    expect(requests.find((r) => r.method === 'PATCH')!.body).not.toHaveProperty('budget');
  });

  it('shows a conflict banner and replaces the form with the server version on 409', async () => {
    const latest = makeProject({ name: 'Riverside Tower (renamed by Ravi)', version: 4 });
    let attempts = 0;
    const { dialog, requests } = await openEdit({
      patch: () => {
        attempts += 1;
        return attempts === 1
          ? errorResponse(409, 'VERSION_CONFLICT', 'Project was changed by someone else', {
              current: latest,
            })
          : jsonResponse({ ...latest, version: 5 });
      },
    });

    await userEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    const banner = await within(dialog).findByRole('alert');
    expect(banner).toHaveTextContent('Someone else changed this project');
    expect(within(dialog).getByLabelText(/^Name/)).toHaveValue('Riverside Tower (renamed by Ravi)');
    // The dialog stays open and the next save carries the fresh version.
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(requests.filter((r) => r.method === 'PATCH')).toHaveLength(2));
    expect(requests.filter((r) => r.method === 'PATCH')[1]!.body).toMatchObject({ version: 4 });
  });

  it('shows a readable message for a closed-project error', async () => {
    const { dialog } = await openEdit({
      patch: () => errorResponse(422, 'PROJECT_CLOSED', 'raw'),
    });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    expect(
      await within(dialog).findByText(
        'This project is closed, so it can no longer be edited or planned.',
      ),
    ).toBeInTheDocument();
  });
});

describe('ProjectDetailPage team dialog', () => {
  it('replaces the team with PUT and the current version', async () => {
    const { requests } = setup({ project: makeProject({ version: 9 }) });
    renderAt(<ProjectDetailPage />, PATH, { route: ROUTE, user: manager() });
    await userEvent.click(await screen.findByRole('button', { name: 'Manage team' }));
    const dialog = await screen.findByRole('dialog', { name: 'Manage team' });

    await userEvent.click(await within(dialog).findByLabelText('Meera Nair'));
    await userEvent.selectOptions(
      within(dialog).getByLabelText('Project role for Meera Nair'),
      'ENGINEER',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save team' }));

    await waitFor(() => expect(requests.some((r) => r.method === 'PUT')).toBe(true));
    expect(requests.find((r) => r.method === 'PUT')!.body).toEqual({
      version: 9,
      team: [
        { userId: ids.user1, projectRole: 'MANAGER' },
        { userId: ids.user3, projectRole: 'ENGINEER' },
      ],
    });
    expect(await screen.findByText('Team updated')).toBeInTheDocument();
  });

  it('removes a person and reports a version conflict with the latest team', async () => {
    const latest = makeProject({
      version: 10,
      team: [{ userId: ids.user3, projectRole: 'MANAGER' }],
    });
    setup({
      project: makeProject({ version: 9 }),
      put: () => errorResponse(409, 'VERSION_CONFLICT', 'raw', { current: latest }),
    });
    renderAt(<ProjectDetailPage />, PATH, { route: ROUTE, user: manager() });
    await userEvent.click(await screen.findByRole('button', { name: 'Manage team' }));
    const dialog = await screen.findByRole('dialog', { name: 'Manage team' });

    await userEvent.click(await within(dialog).findByLabelText('Asha Rao'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save team' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Someone else changed this project',
    );
    expect(within(dialog).getByLabelText('Meera Nair')).toBeChecked();
    expect(within(dialog).getByLabelText('Asha Rao')).not.toBeChecked();
  });
});

describe('ProjectDetailPage realtime', () => {
  it('refetches the project, members, phases and milestones when this project changes', async () => {
    const api = setup();
    const { serverEvent } = renderLive(<ProjectDetailPage />, PATH, {
      route: `${ROUTE}`,
      user: manager(),
    });
    await screen.findByText('Ravi Kumar');
    const before = {
      project: api.count('GET', `/projects/${ids.project}`),
      members: api.count('GET', `/projects/${ids.project}/members`),
      milestones: api.count('GET', `/projects/${ids.project}/milestones`),
    };

    serverEvent('project.updated', ids.project, { id: ids.project });

    await waitFor(() =>
      expect(api.count('GET', `/projects/${ids.project}`)).toBe(before.project + 1),
    );
    await waitFor(() =>
      expect(api.count('GET', `/projects/${ids.project}/members`)).toBe(before.members + 1),
    );
    await waitFor(() =>
      expect(api.count('GET', `/projects/${ids.project}/milestones`)).toBe(before.milestones + 1),
    );
  });

  it('refetches on milestone.updated but ignores events for other projects', async () => {
    const api = setup();
    const { serverEvent } = renderLive(<ProjectDetailPage />, PATH, {
      route: ROUTE,
      user: manager(),
    });
    await screen.findByText('Ravi Kumar');
    const before = api.count('GET', `/projects/${ids.project}`);

    serverEvent('milestone.updated', ids.project2);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(api.count('GET', `/projects/${ids.project}`)).toBe(before);

    serverEvent('milestone.updated', ids.project);
    await waitFor(() => expect(api.count('GET', `/projects/${ids.project}`)).toBe(before + 1));
  });

  it('joins the project room', async () => {
    setup();
    const { socket } = renderLive(<ProjectDetailPage />, PATH, { route: ROUTE, user: manager() });
    await screen.findByRole('heading', { name: 'Riverside Tower' });

    await waitFor(() =>
      expect(socket.emittedEvents('project.join').map((e) => e.args[0])).toContainEqual({
        projectId: ids.project,
      }),
    );
  });
});
