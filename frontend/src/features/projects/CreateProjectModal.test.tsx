import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { SYSTEM_ROLE_PERMISSIONS } from '@site/shared';
import { errorResponse, headerOf, jsonResponse, makeUser, mockFetch } from '@/test/utils';
import ProjectsPage from './ProjectsPage';
import {
  ids,
  makePage,
  makeProject,
  makeUserDto,
  renderAt,
  useDesktopLayout,
} from './test-fixtures';

const PATH = '/projects';

interface PostCall {
  body: Record<string, unknown>;
  headers: RequestInit['headers'];
}

function setup(options: { createResponse?: Response; users?: Response } = {}) {
  const posts: PostCall[] = [];
  const requests: string[] = [];
  mockFetch((url, init) => {
    requests.push(`${init.method ?? 'GET'} ${url}`);
    const { pathname } = new URL(url, 'http://test');
    if (pathname === '/api/v1/projects' && init.method === 'POST') {
      posts.push({ body: JSON.parse(String(init.body)), headers: init.headers });
      return (
        options.createResponse ??
        jsonResponse(
          makeProject({ id: ids.project2, code: 'PRJ-002', name: 'Harbour Mall', version: 0 }),
          201,
        )
      );
    }
    if (pathname === '/api/v1/projects') return jsonResponse(makePage([makeProject()]));
    if (pathname === '/api/v1/users') {
      return (
        options.users ??
        jsonResponse(
          makePage([
            makeUserDto(),
            makeUserDto({ id: ids.user2, name: 'Ravi Kumar', roleKey: 'SITE_ENGINEER' }),
            makeUserDto({
              id: ids.user3,
              name: 'Contractor Joe',
              roleKey: 'CONTRACTOR',
              contractorId: 'c1',
            }),
          ]),
        )
      );
    }
    return errorResponse(404, 'NOT_FOUND', 'unexpected request');
  });
  return { posts, requests };
}

async function openDialog() {
  useDesktopLayout();
  const view = renderAt(<ProjectsPage />, PATH, { route: PATH, user: makeUser('ORG_ADMIN') });
  await screen.findByRole('region', { name: 'Projects' });
  await userEvent.click(screen.getByRole('button', { name: 'New project' }));
  const dialog = await screen.findByRole('dialog', { name: 'New project' });
  return { ...view, dialog };
}

async function fillValid(dialog: HTMLElement, overrides: { budget?: string; end?: string } = {}) {
  await userEvent.type(within(dialog).getByLabelText(/^Name/), '  Harbour Mall ');
  await userEvent.type(within(dialog).getByLabelText(/^Address/), '1 Dock Street');
  await userEvent.type(within(dialog).getByLabelText(/^City/), 'Mumbai');
  await userEvent.type(within(dialog).getByLabelText(/^Budget/), overrides.budget ?? '2500000');
  await userEvent.type(within(dialog).getByLabelText(/^Start date/), '2026-02-01');
  await userEvent.type(
    within(dialog).getByLabelText(/^Expected end date/),
    overrides.end ?? '2026-11-30',
  );
}

describe('CreateProjectModal', () => {
  it('shows field-level messages and sends nothing when the form is empty', async () => {
    const { posts } = setup();
    const { dialog } = await openDialog();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Create project' }));

    expect(await within(dialog).findByText('Name is required')).toBeInTheDocument();
    expect(within(dialog).getByText('Address is required')).toBeInTheDocument();
    expect(within(dialog).getByText('City is required')).toBeInTheDocument();
    expect(within(dialog).getByText('Budget is required')).toBeInTheDocument();
    expect(within(dialog).getByText('Start date is required')).toBeInTheDocument();
    expect(posts).toHaveLength(0);
  });

  it('rejects an end date before the start date and a negative budget', async () => {
    const { posts } = setup();
    const { dialog } = await openDialog();
    await fillValid(dialog, { budget: '-5', end: '2026-01-15' });

    await userEvent.click(within(dialog).getByRole('button', { name: 'Create project' }));

    expect(await within(dialog).findByText('Budget cannot be negative')).toBeInTheDocument();
    expect(
      within(dialog).getByText('End date must be on or after the start date'),
    ).toBeInTheDocument();
    expect(posts).toHaveLength(0);
  });

  it('posts the trimmed values, toasts and opens the new project', async () => {
    const { posts } = setup();
    const { dialog } = await openDialog();
    await fillValid(dialog);

    await userEvent.click(within(dialog).getByRole('button', { name: 'Create project' }));

    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]!.body).toMatchObject({
      name: 'Harbour Mall',
      description: '',
      location: { address: '1 Dock Street', city: 'Mumbai' },
      budget: 2_500_000,
      startDate: '2026-02-01T00:00:00.000Z',
      expectedEndDate: '2026-11-30T00:00:00.000Z',
      team: [],
    });
    expect(headerOf({ headers: posts[0]!.headers }, 'Content-Type')).toBe('application/json');
    expect(await screen.findByText('Project created')).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent(`/projects/${ids.project2}`);
  });

  it('offers only active internal people and sends the chosen team with roles', async () => {
    const { posts, requests } = setup();
    const { dialog } = await openDialog();
    await fillValid(dialog);

    // Contractor accounts are not valid team members, so they are not offered.
    await within(dialog).findByLabelText('Ravi Kumar');
    expect(within(dialog).queryByLabelText('Contractor Joe')).not.toBeInTheDocument();
    expect(requests.some((r) => r.includes('/users?') && r.includes('limit=100'))).toBe(true);

    await userEvent.click(within(dialog).getByLabelText('Ravi Kumar'));
    // Site engineers default to the Engineer project role; the role can be changed.
    expect(within(dialog).getByLabelText('Project role for Ravi Kumar')).toHaveValue('ENGINEER');
    await userEvent.click(within(dialog).getByLabelText('Asha Rao'));
    await userEvent.selectOptions(
      within(dialog).getByLabelText('Project role for Asha Rao'),
      'ENGINEER',
    );

    await userEvent.click(within(dialog).getByRole('button', { name: 'Create project' }));

    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]!.body.team).toEqual([
      { userId: ids.user2, projectRole: 'ENGINEER' },
      { userId: ids.user1, projectRole: 'ENGINEER' },
    ]);
  });

  it('leaves the team field out when the user cannot view users', async () => {
    const { requests } = setup();
    useDesktopLayout();
    const manager = makeUser('PROJECT_MANAGER', {
      permissions: { ...SYSTEM_ROLE_PERMISSIONS.PROJECT_MANAGER, users: 'NONE' },
    });
    renderAt(<ProjectsPage />, PATH, { route: PATH, user: manager });
    await screen.findByRole('region', { name: 'Projects' });
    await userEvent.click(screen.getByRole('button', { name: 'New project' }));

    const dialog = await screen.findByRole('dialog', { name: 'New project' });
    expect(within(dialog).queryByText('Team')).not.toBeInTheDocument();
    expect(requests.some((r) => r.includes('/users'))).toBe(false);
  });

  it('shows a readable message when the server rejects the request', async () => {
    setup({ createResponse: errorResponse(422, 'TEAM_MEMBER_INVALID', 'raw server text') });
    const { dialog } = await openDialog();
    await fillValid(dialog);

    await userEvent.click(within(dialog).getByRole('button', { name: 'Create project' }));

    expect(
      await within(dialog).findByText(
        'Team members must be active internal users of your organization.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText('raw server text')).not.toBeInTheDocument();
    // The dialog stays open so nothing typed is lost.
    expect(within(dialog).getByLabelText(/^Name/)).toHaveValue('  Harbour Mall ');
  });

  it('maps server validation details onto the matching field', async () => {
    setup({
      createResponse: errorResponse(400, 'VALIDATION_ERROR', 'The request is not valid', [
        { path: 'location.city', message: 'City is not recognised' },
      ]),
    });
    const { dialog } = await openDialog();
    await fillValid(dialog);

    await userEvent.click(within(dialog).getByRole('button', { name: 'Create project' }));

    expect(await within(dialog).findByText('City is not recognised')).toBeInTheDocument();
  });
});
