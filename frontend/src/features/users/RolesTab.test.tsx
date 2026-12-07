import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { type RoleDto } from '@site/shared';
import { makeUser, mockFetch, renderWithProviders } from '@/test/utils';
import UsersPage from './UsersPage';
import {
  DEFAULT_ROLES,
  jsonResponse,
  makeUserDto,
  notFoundResponse,
  pageOf,
  parse,
} from '@/test/admin-fixtures';

type Extra = (request: ReturnType<typeof parse>) => Response | undefined;

function setupApi(roles: RoleDto[] = DEFAULT_ROLES, extra: Extra = () => undefined) {
  const calls: Array<ReturnType<typeof parse>> = [];
  mockFetch((url, init) => {
    const request = parse(url, init);
    calls.push(request);
    const custom = extra(request);
    if (custom) return custom;
    if (request.path === '/roles' && request.method === 'GET') return jsonResponse(pageOf(roles));
    if (request.path === '/users') return jsonResponse(pageOf([makeUserDto()]));
    return notFoundResponse();
  });
  return { calls };
}

async function renderRoles(user = makeUser('ORG_ADMIN')) {
  renderWithProviders(<UsersPage />, { user, route: '/users?tab=roles' });
  await screen.findByText('Site Engineer');
}

const radio = (module: string, level: string) =>
  within(screen.getByRole('radiogroup', { name: module })).getByRole('radio', { name: level });

describe('Role editor', () => {
  it('keeps the Organization Admin role read-only', async () => {
    const user = userEvent.setup();
    setupApi();
    await renderRoles();

    await user.click(screen.getByRole('button', { name: 'View Organization Admin' }));
    const dialog = await screen.findByRole('dialog', { name: /Role: Organization Admin/ });

    expect(within(dialog).getByText(/locked and read-only/)).toBeInTheDocument();
    expect(radio('Projects', 'None')).toBeDisabled();
    expect(within(dialog).queryByRole('button', { name: 'Save role' })).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeInTheDocument();
  });

  it('locks the name of a system role but lets its permissions change', async () => {
    const user = userEvent.setup();
    const api = setupApi(DEFAULT_ROLES, (request) =>
      request.method === 'PATCH' ? jsonResponse(DEFAULT_ROLES[2]) : undefined,
    );
    await renderRoles();
    await user.click(screen.getByRole('button', { name: 'Edit Site Engineer' }));
    const dialog = await screen.findByRole('dialog', { name: /Edit role/ });
    expect(within(dialog).getByLabelText(/^Role name/)).toBeDisabled();
    const save = within(dialog).getByRole('button', { name: 'Save role' });
    expect(save).toBeDisabled();

    await user.click(radio('Budget', 'View'));
    await user.click(save);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const patch = api.calls.find((call) => call.method === 'PATCH');
    expect(patch?.path).toBe(`/roles/${DEFAULT_ROLES[2]!.id}`);
    expect(Object.keys(patch?.body ?? {})).toEqual(['permissions']);
    expect((patch?.body?.permissions as Record<string, string>).budget).toBe('VIEW');
    expect((patch?.body?.permissions as Record<string, string>).tasks).toBe('EDIT');
  });
});
