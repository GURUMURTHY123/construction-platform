import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { errorResponse, makeUser, renderWithProviders } from '@/test/utils';
import InventoryPage from './InventoryPage';
import {
  IDS,
  makeMaterial,
  makeProject,
  makeRequest,
  pageOf,
  renderWithRealtime,
  routeFetch,
  serverEvent,
} from '@/test/inventory-fixtures';

const admin = makeUser('ORG_ADMIN');
const engineer = makeUser('SITE_ENGINEER');
const CREATE = 'POST /api/v1/material-requests';

function baseRoutes(extra: Record<string, unknown> = {}) {
  return {
    'GET /api/v1/material-requests': pageOf([makeRequest()]),
    'GET /api/v1/projects': pageOf([makeProject()]),
    'GET /api/v1/materials': pageOf([makeMaterial()]),
    ...extra,
  };
}

async function openRequestDialog(route = '/inventory?tab=requests') {
  const events = userEvent.setup();
  renderWithProviders(<InventoryPage />, { user: admin, route });
  await events.click(await screen.findByRole('button', { name: 'Request material' }));
  const dialog = await screen.findByRole('dialog', { name: 'Request material' });
  await events.selectOptions(
    await within(dialog).findByRole('combobox', { name: /^Project/ }),
    IDS.project,
  );
  await events.click(await within(dialog).findByRole('radio', { name: /Portland cement/ }));
  await events.type(within(dialog).getByLabelText(/^Quantity/), '10');
  return { events, dialog };
}

describe('Request material', () => {
  it('sends the body with an Idempotency-Key and reuses the key when retrying after a network failure', async () => {
    let attempts = 0;
    const api = routeFetch(
      baseRoutes({
        [CREATE]: () => {
          attempts += 1;
          if (attempts === 1) throw new TypeError('Failed to fetch');
          return makeRequest();
        },
      }),
    );
    const { events, dialog } = await openRequestDialog();
    await events.click(within(dialog).getByRole('button', { name: 'Submit request' }));
    expect(await within(dialog).findByText(/could not reach the server/)).toBeInTheDocument();
    await events.click(within(dialog).getByRole('button', { name: 'Submit request' }));

    await waitFor(() => expect(api.to(CREATE)).toHaveLength(2));
    const [first, second] = api.to(CREATE);
    expect(first!.body).toEqual({
      projectId: IDS.project,
      materialId: IDS.cement,
      quantity: 10,
      note: '',
    });
    expect(first!.headers['Idempotency-Key']).toMatch(/^[0-9a-f-]{16,}$/);
    expect(second!.headers['Idempotency-Key']).toBe(first!.headers['Idempotency-Key']);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('maps INSUFFICIENT_STOCK to the available amount and keeps the dialog open', async () => {
    routeFetch(
      baseRoutes({
        [CREATE]: errorResponse(422, 'INSUFFICIENT_STOCK', 'Not enough', { available: 4 }),
      }),
    );
    const { events, dialog } = await openRequestDialog();
    await events.click(within(dialog).getByRole('button', { name: 'Submit request' }));

    expect(await within(dialog).findByText(/Only 4 available/)).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Request material' })).toBeInTheDocument();
  });
});

describe('Inventory page', () => {
  it('keeps the materials table read-only for engineers', async () => {
    routeFetch(baseRoutes());
    renderWithProviders(<InventoryPage />, { user: engineer, route: '/inventory' });

    await screen.findByText('Portland cement 50 kg');
    expect(screen.queryByRole('button', { name: 'New material' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Edit / })).not.toBeInTheDocument();
  });

  it('refetches stock when the server announces a material change', async () => {
    const api = routeFetch(baseRoutes());
    const { socket } = renderWithRealtime(<InventoryPage />, { user: admin, route: '/inventory' });
    await screen.findByText('Portland cement 50 kg');
    const before = api.to('GET /api/v1/materials').length;

    socket.serverEmit('material.updated', serverEvent('material.updated'));
    await waitFor(() => expect(api.to('GET /api/v1/materials').length).toBe(before + 1));
  });
});
