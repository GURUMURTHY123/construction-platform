import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { OrganizationDto } from '@site/shared';
import { makeUser, mockFetch, renderWithProviders } from '@/test/utils';
import {
  LocationProbe,
  jsonResponse,
  notFoundResponse,
  objectId,
  pageOf,
  parse,
} from '@/test/admin-fixtures';
import OrganizationsPage from './OrganizationsPage';

const apex: OrganizationDto = {
  id: objectId(1),
  name: 'Apex Builders',
  slug: 'apex-builders',
  industry: 'Construction',
  headquarters: 'Pune',
  country: 'India',
  address: 'Baner Road, Pune - 411045',
  status: 'ACTIVE',
  createdAt: '2026-01-10T08:00:00.000Z',
};
const harbor: OrganizationDto = {
  id: objectId(2),
  name: 'Harbor Civil',
  slug: 'harbor-civil',
  industry: 'Infrastructure',
  headquarters: 'Chennai',
  country: 'India',
  address: 'Anna Salai, Chennai - 600002',
  status: 'SUSPENDED',
  createdAt: '2026-02-15T08:00:00.000Z',
};

type Extra = (request: ReturnType<typeof parse>) => Response | undefined;

function setupApi(rows: OrganizationDto[] = [apex, harbor], extra: Extra = () => undefined) {
  const calls: Array<ReturnType<typeof parse>> = [];
  mockFetch((url, init) => {
    const request = parse(url, init);
    calls.push(request);
    const custom = extra(request);
    if (custom) return custom;
    if (request.path === '/organizations' && request.method === 'GET') {
      const status = request.query.get('status');
      const matching = status ? rows.filter((row) => row.status === status) : rows;
      // limit=1 requests are the summary counts: only `total` matters there.
      return jsonResponse(pageOf(matching, { total: matching.length }));
    }
    return notFoundResponse();
  });
  const listCalls = () =>
    calls.filter(
      (call) =>
        call.path === '/organizations' && call.method === 'GET' && call.query.get('limit') !== '1',
    );
  return { calls, listCalls };
}

function renderPage(route = '/organizations') {
  return renderWithProviders(
    <>
      <OrganizationsPage />
      <LocationProbe />
    </>,
    { user: makeUser('SUPER_ADMIN'), route },
  );
}

describe('Suspend and activate', () => {
  it('asks first, explains the consequence, then sends the new status', async () => {
    const user = userEvent.setup();
    const api = setupApi([apex, harbor], (request) =>
      request.method === 'PATCH' ? jsonResponse({ ...apex, status: 'SUSPENDED' }) : undefined,
    );
    renderPage();
    await screen.findByText('Apex Builders');

    await user.click(screen.getByRole('button', { name: 'Suspend Apex Builders' }));
    const dialog = await screen.findByRole('dialog', { name: 'Suspend Apex Builders?' });
    expect(within(dialog).getByText(/cannot sign in/)).toBeInTheDocument();
    expect(api.calls.some((call) => call.method === 'PATCH')).toBe(false);
    await user.click(within(dialog).getByRole('button', { name: 'Suspend organization' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const patch = api.calls.find((call) => call.method === 'PATCH');
    expect(patch?.path).toBe(`/organizations/${apex.id}`);
    expect(patch?.body).toEqual({ status: 'SUSPENDED' });
    expect(screen.getByText('Suspended Apex Builders')).toBeInTheDocument();
  });
});

describe('New organization', () => {
  async function openCreate() {
    const user = userEvent.setup();
    await screen.findByText('Apex Builders');
    await user.click(screen.getByRole('button', { name: 'New organization' }));
    const dialog = await screen.findByRole('dialog', { name: 'New organization' });
    return { user, dialog };
  }

  it('creates the organization with its first administrator', async () => {
    const api = setupApi([apex], (request) =>
      request.method === 'POST'
        ? jsonResponse(
            { ...apex, id: objectId(9), name: 'Skyline Homes', slug: 'skyline-homes' },
            201,
          )
        : undefined,
    );
    renderPage();
    const { user, dialog } = await openCreate();

    await user.type(within(dialog).getByLabelText(/^Organization name/), 'Skyline Homes');
    await user.type(within(dialog).getByLabelText(/^Headquarters/), 'Hyderabad');
    await user.type(
      within(dialog).getByLabelText(/^Address/),
      'NCC House, Madhapur, Hyderabad - 500081',
    );
    await user.type(within(dialog).getByLabelText(/^Admin name/), 'Neha Shah');
    await user.type(within(dialog).getByLabelText(/^Admin email/), 'Neha@Skyline.test');
    await user.type(within(dialog).getByLabelText(/^Admin password/), 'Strong123');
    await user.click(within(dialog).getByRole('button', { name: 'Create organization' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.calls.find((call) => call.method === 'POST')?.body).toEqual({
      name: 'Skyline Homes',
      slug: 'skyline-homes',
      industry: 'Construction',
      headquarters: 'Hyderabad',
      country: 'India',
      address: 'NCC House, Madhapur, Hyderabad - 500081',
      status: 'ACTIVE',
      adminName: 'Neha Shah',
      adminEmail: 'neha@skyline.test',
      adminPassword: 'Strong123',
    });
    expect(screen.getByText('Created Skyline Homes')).toBeInTheDocument();
  });
});
