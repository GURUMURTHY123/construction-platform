import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { type RoleKey, type UserDto } from '@site/shared';
import { makeUser, mockFetch, renderWithProviders } from '@/test/utils';
import UsersPage from './UsersPage';
import {
  DEFAULT_ROLES,
  LocationProbe,
  errorResponse,
  jsonResponse,
  makeUserDto,
  notFoundResponse,
  objectId,
  pageOf,
  parse,
} from '@/test/admin-fixtures';

const ravi = makeUserDto();
const meera = makeUserDto({
  id: objectId(12),
  name: 'Meera Iyer',
  email: 'meera@apex-builders.test',
  roleKey: 'PROJECT_MANAGER',
  roleId: objectId(202),
  isActive: false,
});

type Extra = (request: ReturnType<typeof parse>) => Response | undefined;

/** Mocks the users and roles endpoints; `extra` can answer first (for writes and errors). */
function setupApi(users: UserDto[] = [ravi, meera], extra: Extra = () => undefined) {
  const calls: Array<ReturnType<typeof parse>> = [];
  mockFetch((url, init) => {
    const request = parse(url, init);
    calls.push(request);
    const custom = extra(request);
    if (custom) return custom;
    if (request.path === '/users' && request.method === 'GET') {
      return jsonResponse(pageOf(users, { limit: 10 }));
    }
    if (request.path === '/roles') return jsonResponse(pageOf(DEFAULT_ROLES));
    return notFoundResponse();
  });
  const usersCalls = () => calls.filter((c) => c.path === '/users' && c.method === 'GET');
  return { calls, usersCalls, lastUsersQuery: () => usersCalls().at(-1)?.query };
}

function renderUsers(role: RoleKey = 'ORG_ADMIN', route = '/users') {
  return renderWithProviders(
    <>
      <UsersPage />
      <LocationProbe />
    </>,
    { user: makeUser(role), route },
  );
}

describe('New user', () => {
  async function openCreate() {
    const user = userEvent.setup();
    await screen.findByText('Ravi Kumar');
    await user.click(screen.getByRole('button', { name: 'New user' }));
    const dialog = await screen.findByRole('dialog', { name: 'New user' });
    return { user, dialog };
  }

  async function fillValid(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) {
    await user.type(within(dialog).getByLabelText(/^Full name/), 'Priya Nair');
    await user.type(within(dialog).getByLabelText(/^Email/), 'Priya@Apex-Builders.test');
    await user.selectOptions(within(dialog).getByLabelText(/^Role/), 'Site Engineer');
    // The default is a setup link; this test sets the password directly.
    await user.click(within(dialog).getByLabelText(/Set a password now/));
    await user.type(within(dialog).getByLabelText(/^New password/), 'Strong123');
  }

  it('posts the cleaned-up values, confirms with a toast, closes and reloads the list', async () => {
    const api = setupApi([ravi], (request) =>
      request.method === 'POST' && request.path === '/users'
        ? jsonResponse(makeUserDto({ name: 'Priya Nair' }), 201)
        : undefined,
    );
    renderUsers();
    const { user, dialog } = await openCreate();
    await fillValid(user, dialog);
    const before = api.usersCalls().length;

    await user.click(within(dialog).getByRole('button', { name: 'Create user' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const post = api.calls.find((call) => call.method === 'POST');
    expect(post?.path).toBe('/users');
    expect(post?.body).toEqual({
      name: 'Priya Nair',
      email: 'priya@apex-builders.test', // trimmed and lower-cased by the shared schema
      password: 'Strong123',
      roleId: objectId(203),
    });
    expect(screen.getByText('Created Priya Nair')).toBeInTheDocument();
    await waitFor(() => expect(api.usersCalls().length).toBeGreaterThan(before));
  });
});

describe('Edit user', () => {
  async function openEdit(name: string) {
    const user = userEvent.setup();
    await screen.findByText(name);
    await user.click(screen.getByRole('button', { name: `Edit ${name}` }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit user' });
    return { user, dialog };
  }

  it('explains CANNOT_MODIFY_SELF and LAST_ADMIN in plain words', async () => {
    let code = 'CANNOT_MODIFY_SELF';
    setupApi([ravi], (request) =>
      request.method === 'PATCH' ? errorResponse(422, code, 'server text') : undefined,
    );
    renderUsers();
    const { user, dialog } = await openEdit('Ravi Kumar');
    await user.selectOptions(within(dialog).getByLabelText(/^Role/), 'Project Manager');

    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'You cannot change your own role or deactivate yourself',
    );

    code = 'LAST_ADMIN';
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(within(dialog).getByRole('alert')).toHaveTextContent('last active administrator'),
    );
    expect(screen.queryByText('server text')).not.toBeInTheDocument();
  });
});
