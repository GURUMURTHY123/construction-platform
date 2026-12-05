import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { type AuditLogDto } from '@site/shared';
import { makeUser, mockFetch, renderWithProviders } from '@/test/utils';
import {
  LocationProbe,
  jsonResponse,
  makeUserDto,
  notFoundResponse,
  objectId,
  pageOf,
  parse,
} from '@/features/users/test-utils';
import AuditPage from './AuditPage';

const moved: AuditLogDto = {
  id: objectId(1),
  actorId: objectId(11),
  actorName: 'Ravi Kumar',
  action: 'task.moved',
  resourceType: 'task',
  resourceId: objectId(50),
  projectId: objectId(70),
  summary: 'Moved task "Pour slab" from TODO to IN_PROGRESS',
  meta: [{ field: 'status', oldValue: 'TODO', newValue: 'IN_PROGRESS' }],
  createdAt: '2026-12-04T09:30:00.000Z',
};
const updated: AuditLogDto = {
  id: objectId(2),
  actorId: objectId(12),
  actorName: 'Meera Iyer',
  action: 'project.updated',
  resourceType: 'project',
  resourceId: objectId(70),
  projectId: objectId(70),
  summary: 'Updated the project',
  meta: [
    { field: 'expectedEndDate', oldValue: '2027-01-15', newValue: '2027-03-01' },
    { field: 'location', oldValue: { city: 'Pune' }, newValue: { city: 'Mumbai', address: '' } },
    { field: 'description', oldValue: null, newValue: 'Phase two' },
  ],
  createdAt: '2026-12-03T14:00:00.000Z',
};
const created: AuditLogDto = {
  id: objectId(3),
  actorId: null,
  actorName: 'System',
  action: 'project.created',
  resourceType: 'project',
  resourceId: objectId(71),
  projectId: objectId(71),
  summary: 'Created project APX-1 "Harbor Tower"',
  meta: [],
  createdAt: '2026-12-01T08:00:00.000Z',
};

type Extra = (request: ReturnType<typeof parse>) => Response | undefined;

function setupApi(
  entries: AuditLogDto[] = [moved, updated, created],
  extra: Extra = () => undefined,
) {
  const calls: Array<ReturnType<typeof parse>> = [];
  mockFetch((url, init) => {
    const request = parse(url, init);
    calls.push(request);
    const custom = extra(request);
    if (custom) return custom;
    if (request.path === '/audit-logs') return jsonResponse(pageOf(entries));
    if (request.path === '/users') {
      return jsonResponse(pageOf([makeUserDto({ id: objectId(11), name: 'Ravi Kumar' })]));
    }
    if (request.path === '/projects') {
      return jsonResponse(pageOf([{ id: objectId(70), name: 'Harbor Tower', code: 'HT' }]));
    }
    return notFoundResponse();
  });
  const auditCalls = () => calls.filter((call) => call.path === '/audit-logs');
  return { calls, auditCalls, lastQuery: () => auditCalls().at(-1)?.query };
}

function renderAudit(route = '/audit', user = makeUser('ORG_ADMIN')) {
  return renderWithProviders(
    <>
      <AuditPage />
      <LocationProbe />
    </>,
    { user, route },
  );
}

describe('Audit log table', () => {
  it('expands an entry to a readable field-level diff', async () => {
    const user = userEvent.setup();
    setupApi();
    renderAudit();
    await screen.findByText(/Pour slab/);

    await user.click(screen.getByRole('button', { name: /Show changes: Updated the project/ }));

    const changes = screen.getByRole('list', { name: 'Changes' });
    expect(within(changes).getByText('Expected end date')).toBeInTheDocument();
    expect(within(changes).getByText('15 Jan 2027')).toBeInTheDocument();
    expect(within(changes).getByText('1 Mar 2027')).toBeInTheDocument();
    expect(within(changes).getByText('City: Pune')).toBeInTheDocument();
    expect(within(changes).getByText('City: Mumbai')).toBeInTheDocument();
    expect(within(changes).getByText('empty')).toBeInTheDocument();
    expect(changes.textContent).not.toMatch(/[{}"]/);
    expect(screen.getByRole('button', { name: /Hide changes/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });
});

describe('Audit filters', () => {
  it('sends the chosen record type and action, and keeps them in the URL', async () => {
    const user = userEvent.setup();
    const api = setupApi();
    renderAudit();
    await screen.findByText(/Pour slab/);

    await user.selectOptions(screen.getByLabelText('Record type'), 'Material request');
    await user.selectOptions(screen.getByLabelText('Action'), 'Task moved');

    await waitFor(() => expect(api.lastQuery()?.get('action')).toBe('task.moved'));
    expect(api.lastQuery()?.get('resourceType')).toBe('materialRequest');
    expect(screen.getByTestId('location')).toHaveTextContent('type=materialRequest');
    expect(screen.getByTestId('location')).toHaveTextContent('action=task.moved');
  });
});
