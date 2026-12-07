import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { errorResponse, jsonResponse, makeUser, mockFetch } from '@/test/utils';
import ProjectsPage from './ProjectsPage';
import {
  ids,
  makePage,
  makeProject,
  renderAt,
  renderLive,
  useDesktopLayout,
} from './test-fixtures';

const PATH = '/projects';

interface ListCall {
  params: URLSearchParams;
}

/** A fetch mock for GET /projects that records each request's query string. */
function mockList(respond: (params: URLSearchParams) => Response | undefined = () => undefined) {
  const calls: ListCall[] = [];
  const fetchMock = mockFetch((url) => {
    const parsed = new URL(url, 'http://test');
    if (parsed.pathname === '/api/v1/projects') {
      calls.push({ params: parsed.searchParams });
      return (
        respond(parsed.searchParams) ??
        jsonResponse(
          makePage([
            makeProject(),
            makeProject({
              id: ids.project2,
              code: 'PRJ-002',
              name: 'Harbour Mall',
              status: 'PLANNING',
              team: [],
            }),
          ]),
        )
      );
    }
    return errorResponse(404, 'NOT_FOUND', 'unexpected request');
  });
  return { calls, fetchMock, last: () => calls[calls.length - 1]!.params };
}

describe('ProjectsPage list', () => {
  it('shows a loading state, then one row per project with status, city, team and budget', async () => {
    useDesktopLayout();
    mockList();
    renderAt(<ProjectsPage />, PATH, { route: PATH, user: makeUser('PROJECT_MANAGER') });

    expect(screen.getByRole('status', { name: 'Loading projects' })).toBeInTheDocument();

    const table = await screen.findByRole('region', { name: 'Projects' });
    const rows = within(table).getAllByRole('row');
    // One header row plus two projects.
    expect(rows).toHaveLength(3);
    expect(within(rows[1]!).getByText('PRJ-001')).toBeInTheDocument();
    expect(within(rows[1]!).getByRole('link', { name: 'Riverside Tower' })).toHaveAttribute(
      'href',
      `/projects/${ids.project}`,
    );
    expect(within(rows[1]!).getByText('Pune')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Active')).toBeInTheDocument();
    expect(within(rows[2]!).getByText('Planning')).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'Budget' })).toBeInTheDocument();
  });

  it('leaves the budget column out when the API omits budget (role without budget access)', async () => {
    useDesktopLayout();
    mockList(() => jsonResponse(makePage([{ ...makeProject(), budget: undefined }])));
    renderAt(<ProjectsPage />, PATH, { route: PATH, user: makeUser('SITE_ENGINEER') });

    const table = await screen.findByRole('region', { name: 'Projects' });
    expect(within(table).queryByRole('columnheader', { name: 'Budget' })).not.toBeInTheDocument();
  });

  it('becomes stacked cards on a narrow screen', async () => {
    mockList();
    renderAt(<ProjectsPage />, PATH, { route: PATH, user: makeUser('PROJECT_MANAGER') });

    const link = await screen.findByRole('link', { name: /Riverside Tower/ });
    expect(link).toHaveAttribute('href', `/projects/${ids.project}`);
    expect(screen.queryByRole('region', { name: 'Projects' })).not.toBeInTheDocument();
  });

  it('opens the detail page when a row is clicked', async () => {
    useDesktopLayout();
    mockList();
    renderAt(<ProjectsPage />, PATH, { route: PATH, user: makeUser('PROJECT_MANAGER') });

    // Click the city cell (not the name link) to prove the whole row is clickable.
    const [cell] = await screen.findAllByText('Pune');
    await userEvent.click(cell!);

    expect(screen.getByTestId('location')).toHaveTextContent(`/projects/${ids.project}`);
  });

  it('shows an error with a retry that loads the list', async () => {
    useDesktopLayout();
    let fail = true;
    mockList(() => (fail ? errorResponse(500, 'INTERNAL_ERROR', 'boom') : undefined));
    renderAt(<ProjectsPage />, PATH, { route: PATH, user: makeUser('PROJECT_MANAGER') });

    expect(await screen.findByRole('alert')).toHaveTextContent('We could not load your projects');

    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'Riverside Tower' })).toBeInTheDocument();
  });

  it('offers to create the first project when there are none', async () => {
    mockList(() => jsonResponse(makePage([], { total: 0 })));
    renderAt(<ProjectsPage />, PATH, { route: PATH, user: makeUser('PROJECT_MANAGER') });

    expect(await screen.findByText('No projects yet')).toBeInTheDocument();
    // The header button and the empty-state call to action.
    expect(screen.getAllByRole('button', { name: 'New project' })).toHaveLength(2);
  });

  it('hides "New project" for roles that cannot create projects', async () => {
    mockList(() => jsonResponse(makePage([], { total: 0 })));
    renderAt(<ProjectsPage />, PATH, { route: PATH, user: makeUser('SITE_ENGINEER') });

    expect(await screen.findByText('No projects yet')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New project' })).not.toBeInTheDocument();
    expect(screen.getByText('Projects you are added to will show up here.')).toBeInTheDocument();
  });
});

describe('ProjectsPage filters, sort and paging (kept in the URL)', () => {
  it('sends the status filter to the API and writes it to the URL', async () => {
    useDesktopLayout();
    const list = mockList();
    renderAt(<ProjectsPage />, PATH, { route: PATH, user: makeUser('PROJECT_MANAGER') });
    await screen.findByRole('region', { name: 'Projects' });

    await userEvent.selectOptions(screen.getByLabelText('Status'), 'ON_HOLD');

    await waitFor(() => expect(list.last().get('status')).toBe('ON_HOLD'));
    expect(screen.getByTestId('location')).toHaveTextContent('status=ON_HOLD');
  });

  it('debounces the search box: one request after typing stops, not one per key', async () => {
    useDesktopLayout();
    const list = mockList();
    renderAt(<ProjectsPage />, PATH, { route: PATH, user: makeUser('PROJECT_MANAGER') });
    await screen.findByRole('region', { name: 'Projects' });
    const before = list.calls.length;

    await userEvent.type(screen.getByLabelText('Search'), 'tower');

    await waitFor(() => expect(list.last().get('q')).toBe('tower'));
    const withQuery = list.calls.slice(before).filter((call) => call.params.has('q'));
    expect(withQuery).toHaveLength(1);
    expect(screen.getByTestId('location')).toHaveTextContent('q=tower');
  });

  it('filters by city and goes back to page 1', async () => {
    useDesktopLayout();
    const list = mockList(() =>
      jsonResponse(makePage([makeProject()], { total: 25, totalPages: 3 })),
    );
    renderAt(<ProjectsPage />, PATH, {
      route: '/projects?page=2',
      user: makeUser('PROJECT_MANAGER'),
    });
    await screen.findByRole('region', { name: 'Projects' });
    expect(list.last().get('page')).toBe('2');

    await userEvent.type(screen.getByLabelText(/^City/), 'Pune');

    await waitFor(() => expect(list.last().get('city')).toBe('Pune'));
    expect(list.last().get('page')).toBe('1');
  });

  it('restores page, filters and sort from the URL on load', async () => {
    useDesktopLayout();
    const list = mockList(() =>
      jsonResponse(makePage([makeProject()], { page: 2, total: 25, totalPages: 3 })),
    );
    renderAt(<ProjectsPage />, PATH, {
      route: '/projects?page=2&status=ACTIVE&city=Pune&q=tower&sort=name:asc',
      user: makeUser('PROJECT_MANAGER'),
    });

    await screen.findByRole('region', { name: 'Projects' });
    expect(Object.fromEntries(list.last())).toMatchObject({
      page: '2',
      status: 'ACTIVE',
      city: 'Pune',
      q: 'tower',
      sort: 'name:asc',
      limit: '10',
    });
    expect(screen.getByLabelText('Status')).toHaveValue('ACTIVE');
    expect(screen.getByLabelText('Sort by')).toHaveValue('name:asc');
    expect(screen.getByLabelText('Search')).toHaveValue('tower');
  });

  it('changes the sort field and direction', async () => {
    useDesktopLayout();
    const list = mockList();
    renderAt(<ProjectsPage />, PATH, { route: PATH, user: makeUser('PROJECT_MANAGER') });
    await screen.findByRole('region', { name: 'Projects' });
    expect(list.last().get('sort')).toBe('createdAt:desc');

    await userEvent.selectOptions(screen.getByLabelText('Sort by'), 'Name, Z to A');
    await waitFor(() => expect(list.last().get('sort')).toBe('name:desc'));

    await userEvent.selectOptions(screen.getByLabelText('Sort by'), 'Name, A to Z');
    await waitFor(() => expect(list.last().get('sort')).toBe('name:asc'));
    expect(screen.getByTestId('location')).toHaveTextContent('sort=name%3Aasc');
  });

  it('moves between pages with the pagination controls', async () => {
    useDesktopLayout();
    const list = mockList((params) =>
      jsonResponse(
        makePage([makeProject()], { page: Number(params.get('page')), total: 25, totalPages: 3 }),
      ),
    );
    renderAt(<ProjectsPage />, PATH, { route: PATH, user: makeUser('PROJECT_MANAGER') });
    await screen.findByText(/Page 1 of 3/);

    await userEvent.click(screen.getByRole('button', { name: 'Next' }));

    await waitFor(() => expect(list.last().get('page')).toBe('2'));
    expect(await screen.findByText(/Page 2 of 3/)).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('page=2');
  });

  it('explains an empty result under filters and clears them', async () => {
    useDesktopLayout();
    const list = mockList((params) =>
      params.get('status') ? jsonResponse(makePage([], { total: 0 })) : undefined,
    );
    renderAt(<ProjectsPage />, PATH, {
      route: '/projects?status=CANCELLED',
      user: makeUser('PROJECT_MANAGER'),
    });

    expect(await screen.findByText('No projects match these filters')).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole('button', { name: 'Clear filters' })[0]!);

    expect(await screen.findByRole('link', { name: 'Riverside Tower' })).toBeInTheDocument();
    expect(list.last().has('status')).toBe(false);
    expect(screen.getByTestId('location')).not.toHaveTextContent('status=');
  });
});

describe('ProjectsPage realtime', () => {
  it('refetches the list when a project is created elsewhere', async () => {
    useDesktopLayout();
    const list = mockList();
    const { serverEvent } = renderLive(<ProjectsPage />, PATH, {
      route: PATH,
      user: makeUser('PROJECT_MANAGER'),
    });
    await screen.findByRole('region', { name: 'Projects' });
    const before = list.calls.length;

    serverEvent('project.created', undefined, { id: ids.project2 });

    await waitFor(() => expect(list.calls.length).toBeGreaterThan(before));
  });
});
