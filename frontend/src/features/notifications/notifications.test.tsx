import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { NotificationDto } from '@site/shared';
import { makeUser, mockFetch } from '@/test/utils';
import {
  LocationProbe,
  errorResponse,
  jsonResponse,
  notFoundResponse,
  objectId,
  pageOf,
  parse,
  renderWithFakeSocket,
} from '@/features/users/test-utils';
import { NotificationCenter } from './NotificationCenter';

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

function makeNotification(overrides: Partial<NotificationDto> = {}): NotificationDto {
  return {
    id: objectId(1),
    type: 'TASK_ASSIGNED',
    title: 'New task assigned',
    body: 'Pour level 3 slab is now yours',
    priority: 'LOW',
    resource: { type: 'task', id: objectId(50), projectId: objectId(70) },
    readAt: null,
    createdAt: hoursAgo(2),
    ...overrides,
  };
}

const assigned = makeNotification();
const approval = makeNotification({
  id: objectId(2),
  type: 'APPROVAL_REQUESTED',
  title: 'Approval needed',
  body: 'Concrete order awaits your decision',
  priority: 'HIGH',
  resource: { type: 'approval', id: objectId(60), projectId: objectId(70) },
});
const readOne = makeNotification({
  id: objectId(3),
  type: 'COMMENT_ADDED',
  title: 'New comment',
  body: 'Asha commented on Pour level 3 slab',
  resource: { type: 'task', id: objectId(50), projectId: objectId(70) },
  readAt: hoursAgo(1),
});

/** A tiny stateful server: unread count follows what has been marked read. */
function setupApi(initial: NotificationDto[] = [assigned, approval, readOne]) {
  const state = { items: initial.map((item) => ({ ...item })) };
  const calls: Array<ReturnType<typeof parse>> = [];
  const unread = () => state.items.filter((item) => item.readAt === null).length;
  const hooks: { onMarkRead?: () => Promise<void>; failReadAll?: boolean } = {};

  mockFetch(async (url, init) => {
    const request = parse(url, init);
    calls.push(request);
    if (request.path === '/notifications/unread-count') return jsonResponse({ count: unread() });
    if (request.path === '/notifications' && request.method === 'GET') {
      const onlyUnread = request.query.get('unreadOnly') === 'true';
      const rows = state.items.filter((item) => !onlyUnread || item.readAt === null);
      return jsonResponse(pageOf(rows));
    }
    if (request.path === '/notifications/read-all') {
      if (hooks.failReadAll) return errorResponse(500, 'X', 'boom');
      await hooks.onMarkRead?.();
      state.items.forEach((item) => (item.readAt ??= new Date().toISOString()));
      return jsonResponse({ updated: 2 });
    }
    const markRead = /^\/notifications\/(\w+)\/read$/.exec(request.path);
    if (markRead) {
      await hooks.onMarkRead?.();
      const item = state.items.find((candidate) => candidate.id === markRead[1]);
      if (item) item.readAt ??= new Date().toISOString();
      return jsonResponse(item);
    }
    return notFoundResponse();
  });
  return { state, calls, hooks, unread };
}

function renderCenter(user = makeUser('PROJECT_MANAGER'), route = '/') {
  return renderWithFakeSocket(
    <>
      <NotificationCenter />
      <LocationProbe />
    </>,
    { user, route },
  );
}

const bell = (name: RegExp | string = /^Notifications/) => screen.getByRole('button', { name });

describe('Notification bell', () => {
  it('never calls the notifications API for a user without an organization', async () => {
    const user = userEvent.setup();
    const api = setupApi();
    renderCenter(makeUser('SUPER_ADMIN'));

    expect(bell('Notifications')).toBeInTheDocument();
    await user.click(bell('Notifications'));

    expect(await screen.findByText('No notifications here')).toBeInTheDocument();
    expect(api.calls).toHaveLength(0);
  });
});

describe('Realtime notifications', () => {
  const incoming = (overrides: Partial<NotificationDto> = {}, userId = makeUser().id) => ({
    type: 'notification.created',
    organizationId: 'o1',
    actorId: null,
    occurredAt: new Date().toISOString(),
    payload: {
      userId,
      notification: makeNotification({ id: objectId(9), title: 'Deadline tomorrow', ...overrides }),
    },
  });

  it('raises the badge when a notification arrives', async () => {
    setupApi();
    const { socket } = renderCenter();
    await screen.findByRole('button', { name: 'Notifications, 2 unread' });
    act(() => socket().simulateConnect());

    act(() => socket().serverEmit('notification.created', incoming()));

    expect(
      await screen.findByRole('button', { name: 'Notifications, 3 unread' }),
    ).toBeInTheDocument();
  });
});
