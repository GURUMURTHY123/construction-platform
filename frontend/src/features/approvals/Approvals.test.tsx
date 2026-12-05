import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { makeUser, renderWithProviders } from '@/test/utils';
import {
  IDS,
  makeProject,
  pageOf,
  renderWithRealtime,
  routeFetch,
  serverEvent,
} from '@/features/inventory/test-fixtures';
import ApprovalsPage from './ApprovalsPage';
import { ApprovalCard } from './index';
import { makeApproval } from './test-fixtures';

const APPROVALS = 'GET /api/v1/approvals';
const DECISION = `POST /api/v1/approvals/${IDS.approval}/decision`;
const manager = makeUser('PROJECT_MANAGER');

function baseRoutes(extra: Record<string, unknown> = {}) {
  return {
    [APPROVALS]: pageOf([makeApproval()]),
    'GET /api/v1/projects': pageOf([makeProject()]),
    ...extra,
  };
}

describe('Approval decisions', () => {
  it('approves without a comment', async () => {
    const user = userEvent.setup();
    const api = routeFetch(baseRoutes({ [DECISION]: makeApproval({ status: 'APPROVED' }) }));
    renderWithProviders(<ApprovalCard approval={makeApproval()} />, { user: manager });

    await user.click(screen.getByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('dialog', { name: 'Approve this request' });
    await user.click(within(dialog).getByRole('button', { name: 'Confirm approval' }));

    await waitFor(() => expect(api.to(DECISION)).toHaveLength(1));
    expect(api.to(DECISION)[0]!.body).toEqual({ decision: 'APPROVE' });
  });

  it('requires a comment of at least 3 characters to reject', async () => {
    const user = userEvent.setup();
    const api = routeFetch(baseRoutes({ [DECISION]: makeApproval({ status: 'REJECTED' }) }));
    renderWithProviders(<ApprovalCard approval={makeApproval()} />, { user: manager });

    await user.click(screen.getByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reject this request' });
    await user.type(within(dialog).getByLabelText(/Reason for rejecting/), 'no');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm rejection' }));
    expect(
      await within(dialog).findByText(
        'A comment of at least 3 characters is required when rejecting',
      ),
    ).toBeInTheDocument();
    expect(api.to(DECISION)).toHaveLength(0);

    await user.type(within(dialog).getByLabelText(/Reason for rejecting/), ', over budget');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm rejection' }));
    await waitFor(() => expect(api.to(DECISION)).toHaveLength(1));
    expect(api.to(DECISION)[0]!.body).toEqual({ decision: 'REJECT', comment: 'no, over budget' });
  });

  it('hides Approve and Reject from the requester', () => {
    routeFetch(baseRoutes());
    const requester = makeUser('PROJECT_MANAGER', { id: IDS.otherUser });
    renderWithProviders(<ApprovalCard approval={makeApproval()} />, { user: requester });
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument();
  });
});

describe('Approvals page', () => {
  it('refetches when a new approval is announced', async () => {
    const api = routeFetch(baseRoutes());
    const { socket } = renderWithRealtime(<ApprovalsPage />, {
      user: manager,
      route: '/approvals',
    });
    await screen.findByRole('article');
    const before = api.to(APPROVALS).length;

    socket.serverEmit('approval.created', serverEvent('approval.created'));
    await waitFor(() => expect(api.to(APPROVALS).length).toBeGreaterThan(before));
  });
});
