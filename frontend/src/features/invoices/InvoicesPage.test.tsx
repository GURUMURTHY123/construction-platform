import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { formatCurrency } from '@/lib/format';
import { errorResponse, makeUser, renderWithProviders } from '@/test/utils';
import {
  makeAssignment,
  makeContractor,
  makeInvoice,
  makeProject,
  mockApi,
  oid,
  ok,
  page,
} from '@/features/contractors/test-helpers';
import InvoicesPage from './InvoicesPage';

const invoiceUrl = (id: string) => `/api/v1/invoices/${id}`;

const draft = makeInvoice({ id: oid(501), number: 'INV-0001', status: 'DRAFT' });
const submitted = makeInvoice({
  id: oid(502),
  number: 'INV-0002',
  status: 'SUBMITTED',
  approvalId: oid(901),
});
const approved = makeInvoice({ id: oid(503), number: 'INV-0003', status: 'APPROVED' });
const rejected = makeInvoice({
  id: oid(504),
  number: 'INV-0004',
  status: 'REJECTED',
  rejectionReason: 'Quantities do not match the site measurement',
});
const paid = makeInvoice({ id: oid(505), number: 'INV-0005', status: 'PAID' });

function routes(extra: Parameters<typeof mockApi>[0] = {}) {
  return {
    'GET /api/v1/invoices': ok(page([draft, submitted, approved, rejected, paid])),
    'GET /api/v1/assignments': ok(page([makeAssignment()])),
    'GET /api/v1/projects': ok(page([makeProject()])),
    'GET /api/v1/contractors': ok(page([makeContractor()])),
    ...extra,
  };
}

describe('InvoicesPage as a contractor', () => {
  const renderMine = () =>
    renderWithProviders(<InvoicesPage />, {
      route: '/invoices',
      user: makeUser('CONTRACTOR', { contractorId: oid(101) }),
    });

  it('offers only the actions that fit each invoice status', async () => {
    mockApi(routes());
    renderMine();
    await screen.findByRole('heading', { name: 'INV-0001' });

    const has = (verb: string, number: string) =>
      screen.queryByRole('button', { name: `${verb} ${number}` }) !== null;

    // DRAFT: edit, submit, delete
    expect(['Edit', 'Submit', 'Delete'].map((verb) => has(verb, 'INV-0001'))).toEqual([
      true,
      true,
      true,
    ]);
    // SUBMITTED: only withdraw
    expect(has('Withdraw', 'INV-0002')).toBe(true);
    expect(has('Edit', 'INV-0002')).toBe(false);
    // REJECTED: revise, with the reason shown prominently
    expect(has('Revise', 'INV-0004')).toBe(true);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Quantities do not match the site measurement',
    );
    // APPROVED and PAID are read-only
    for (const number of ['INV-0003', 'INV-0005']) {
      for (const verb of ['Edit', 'Submit', 'Delete', 'Withdraw', 'Revise']) {
        expect(has(verb, number)).toBe(false);
      }
    }
  });

  it('turns EXCEEDS_AGREED_COST details into "Only X of the agreed cost is left"', async () => {
    mockApi(
      routes({
        'POST /api/v1/invoices': () =>
          errorResponse(422, 'EXCEEDS_AGREED_COST', 'raw', {
            agreedCost: 100000,
            alreadyInvoiced: 92500,
            requested: 5000,
          }),
      }),
    );
    renderMine();
    await userEvent.click(await screen.findByRole('button', { name: /new invoice/i }));
    const dialog = await screen.findByRole('dialog', { name: /new invoice/i });
    await within(dialog).findByRole('option', { name: /APX-001/ });
    await userEvent.selectOptions(within(dialog).getByLabelText(/^Assignment/), oid(301));
    await userEvent.type(within(dialog).getByLabelText(/^Amount/), '5000');
    await userEvent.type(within(dialog).getByLabelText(/^Description/), 'Stage 3');
    await userEvent.click(within(dialog).getByRole('button', { name: /create draft/i }));

    expect(
      await within(dialog).findByText(
        new RegExp(`Only ${formatCurrency(7500)} of the agreed cost is left`),
      ),
    ).toBeInTheDocument();
  });
});

describe('InvoicesPage as staff', () => {
  it('lets staff with EDIT pay an approved invoice and says it was booked to the budget', async () => {
    const api = mockApi(
      routes({ [`POST ${invoiceUrl(approved.id)}/pay`]: ok({ ...approved, status: 'PAID' }) }),
    );
    renderWithProviders(<InvoicesPage />, {
      route: '/invoices',
      user: makeUser('PROJECT_MANAGER'),
    });

    await userEvent.click(await screen.findByRole('button', { name: 'Mark INV-0003 as paid' }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Mark as paid' }),
    );

    await waitFor(() => expect(api.to('POST', `${invoiceUrl(approved.id)}/pay`)).toHaveLength(1));
    expect(await screen.findByText(/was booked to the project budget/i)).toBeInTheDocument();
  });
});
