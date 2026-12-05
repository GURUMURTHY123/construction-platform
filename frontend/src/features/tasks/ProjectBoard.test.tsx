import { createElement } from 'react';
import { act, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DndContextProps, DragEndEvent } from '@dnd-kit/core';
import type { TaskDto } from '@site/shared';
import { RealtimeClient } from '@/lib/socket';
import type { SocketContextValue } from '@/features/realtime/SocketProvider';
import { FakeSocket } from '@/test/fake-socket';
import {
  errorResponse,
  jsonResponse,
  makeSocketValue,
  makeUser,
  renderWithProviders,
} from '@/test/utils';
import { resetMutationIds } from './mutation-ids';
import { ProjectBoard } from './ProjectBoard';
import {
  callsTo,
  LocationProbe,
  makeMember,
  makeTask,
  mockApi,
  pageOf,
  PROJECT_ID,
  type RouteHandler,
} from './test-fixtures';

// Dragging cannot be simulated in jsdom, so the test grabs the props of the real <DndContext> and
// calls onDragEnd with a drop event: the same function dnd-kit calls when a card is released.
const dnd = vi.hoisted(() => ({ props: null as DndContextProps | null }));
vi.mock('@dnd-kit/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@dnd-kit/core')>();
  return {
    ...actual,
    DndContext: (props: DndContextProps) => {
      dnd.props = props;
      return createElement(actual.DndContext, props);
    },
  };
});

const ME = makeUser('PROJECT_MANAGER');
const MEMBERS = [
  makeMember({ userId: ME.id, name: 'Asha Rao' }),
  makeMember({
    userId: 'user-2',
    name: 'Ravi Kumar',
    roleKey: 'SITE_ENGINEER',
    projectRole: 'ENGINEER',
  }),
];

function seedTasks(): TaskDto[] {
  return [
    makeTask({
      id: 't1',
      title: 'Pour foundation',
      status: 'TODO',
      position: 1024,
      priority: 'HIGH',
      assigneeId: ME.id,
      dueDate: '2020-01-01T00:00:00.000Z',
      version: 2,
    }),
    makeTask({
      id: 't2',
      title: 'Install rebar',
      status: 'TODO',
      position: 2048,
      assigneeId: 'user-2',
    }),
    makeTask({
      id: 't3',
      title: 'Wire conduits',
      status: 'IN_PROGRESS',
      position: 1024,
      dependsOn: ['t1'],
      blockedBy: ['t1'],
    }),
    makeTask({ id: 't4', title: 'Final inspection', status: 'REVIEW', position: 1024 }),
    makeTask({ id: 't5', title: 'Site survey', status: 'DONE', position: 1024 }),
  ];
}

function boardApi(routes: Record<string, RouteHandler> = {}, tasks = seedTasks()) {
  return mockApi({
    'GET /tasks': () => jsonResponse(pageOf(tasks)),
    'GET /projects/:id/members': () => jsonResponse(MEMBERS),
    'GET /tasks/:id': ({ params }) => jsonResponse(tasks.find((t) => t.id === params.id)),
    'GET /tasks/:id/comments': () => jsonResponse(pageOf([])),
    ...routes,
  });
}

function renderBoard(
  options: { user?: ReturnType<typeof makeUser>; route?: string; socket?: SocketContextValue } = {},
) {
  return renderWithProviders(
    <>
      <ProjectBoard projectId={PROJECT_ID} />
      <LocationProbe />
    </>,
    {
      user: options.user ?? ME,
      route: options.route ?? '/projects/p1?tab=board',
      socket: options.socket,
    },
  );
}

const column = (name: string) => within(screen.getByRole('region', { name }));
const card = (title: string) => screen.getByRole('button', { name: new RegExp(`^${title}\\.`) });
const findCard = (title: string) =>
  screen.findByRole('button', { name: new RegExp(`^${title}\\.`) });

/** Releases a card over another card (or a column id) the way dnd-kit would. */
function drop(activeId: string, overId: string) {
  const rect = { top: 0, left: 0, right: 100, bottom: 80, width: 100, height: 80 };
  act(() => {
    dnd.props?.onDragEnd?.({
      active: { id: activeId, rect: { current: { initial: null, translated: null } } },
      over: { id: overId, rect },
    } as unknown as DragEndEvent);
  });
}

beforeEach(() => {
  resetMutationIds();
  dnd.props = null;
});

describe('ProjectBoard', () => {
  it('puts the card back and explains when someone else changed it first (409)', async () => {
    let conflicted = false;
    const current = makeTask({
      id: 't2',
      title: 'Install rebar (edited)',
      status: 'TODO',
      position: 2048,
      version: 5,
    });
    boardApi({
      'GET /tasks': () =>
        jsonResponse(pageOf(seedTasks().map((t) => (conflicted && t.id === 't2' ? current : t)))),
      'POST /tasks/:id/move': () => {
        conflicted = true;
        return errorResponse(409, 'VERSION_CONFLICT', 'Task was changed by someone else', {
          current,
        });
      },
    });
    renderBoard();
    await findCard('Install rebar');

    drop('t2', 't3');

    expect(await screen.findByText('Updated by someone else')).toBeInTheDocument();
    expect(
      await column('To do').findByRole('button', { name: /^Install rebar \(edited\)\./ }),
    ).toBeInTheDocument();
  });

  it('refuses a drop into Done on a blocked card without calling the API', async () => {
    const mock = boardApi();
    renderBoard();
    await findCard('Wire conduits');

    drop('t3', 'DONE');

    expect(await screen.findByText('Finish these first: Pour foundation')).toBeInTheDocument();
    expect(callsTo(mock, 'POST', '/tasks/t3/move')).toHaveLength(0);
  });

  it('keeps contractors out of Done and hides creation controls', async () => {
    const mock = boardApi();
    renderBoard({ user: makeUser('CONTRACTOR', { contractorId: 'c1' }) });
    await findCard('Install rebar');

    expect(screen.queryByRole('button', { name: /Add task/ })).not.toBeInTheDocument();
    drop('t2', 'DONE');
    expect(
      await screen.findByText('Only the project team can mark a task as done'),
    ).toBeInTheDocument();
    expect(callsTo(mock, 'POST', '/tasks/t2/move')).toHaveLength(0);
  });

  it("applies someone else's move from realtime and highlights the card", async () => {
    const fake = new FakeSocket('token');
    const client = new RealtimeClient({ factory: () => fake, getToken: () => 'token' });
    client.connect();
    fake.simulateConnect();
    const socket = makeSocketValue({
      subscribe: client.subscribe.bind(client) as SocketContextValue['subscribe'],
      joinProject: (id) => client.joinProject(id),
      leaveProject: (id) => client.leaveProject(id),
    });
    boardApi();
    renderBoard({ socket });
    await findCard('Install rebar');

    const moved = makeTask({
      id: 't2',
      title: 'Install rebar',
      status: 'REVIEW',
      position: 2048,
      version: 4,
    });
    act(() =>
      fake.serverEmit('task.moved', {
        type: 'task.moved',
        organizationId: 'org',
        projectId: PROJECT_ID,
        actorId: 'user-2',
        payload: { task: moved, from: 'TODO', to: 'REVIEW' },
        occurredAt: '2026-12-05T10:00:00.000Z',
      }),
    );

    await waitFor(() =>
      expect(
        column('In review').getByRole('button', { name: /^Install rebar\./ }),
      ).toBeInTheDocument(),
    );
    expect(card('Install rebar')).toHaveAttribute('data-flash', 'true');
  });
});
