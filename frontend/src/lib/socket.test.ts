import { describe, expect, it, vi } from 'vitest';
import { RealtimeClient, type DomainEvent } from './socket';
import { createFakeSocketFactory } from '@/test/fake-socket';

function setup(token: string | null = 'token-1', refreshAuth?: () => Promise<boolean>) {
  const fake = createFakeSocketFactory();
  let currentToken = token;
  const client = new RealtimeClient({
    factory: fake.factory,
    getToken: () => currentToken,
    refreshAuth,
    joinTimeoutMs: 50,
  });
  return { client, ...fake, setToken: (value: string | null) => (currentToken = value) };
}

const projectEvent: DomainEvent = {
  type: 'task.moved',
  organizationId: 'org-1',
  projectId: 'p1',
  actorId: 'u1',
  payload: { taskId: 't1' },
  occurredAt: '2026-12-05T10:00:00.000Z',
};

describe('RealtimeClient', () => {
  it('does not create a socket without a token', () => {
    const { client, sockets } = setup(null);
    client.connect();
    expect(sockets).toHaveLength(0);
    expect(client.getState()).toBe('disconnected');
  });

  it('connects with the access token and reports its state', () => {
    const { client, latest } = setup();
    client.connect();

    expect(latest().token).toBe('token-1');
    expect(client.getState()).toBe('connecting');
    latest().simulateConnect();
    expect(client.getState()).toBe('connected');
    latest().simulateDisconnect();
    expect(client.getState()).toBe('disconnected');
  });

  it('joins a project room and resolves with the server acknowledgement', async () => {
    const { client, latest } = setup();
    client.connect();
    latest().simulateConnect();

    await expect(client.joinProject('p1')).resolves.toEqual({ ok: true });

    expect(latest().emittedEvents('project.join')[0]!.args[0]).toEqual({ projectId: 'p1' });
  });

  it('reports NOT_CONNECTED before the socket is up, then joins once it connects', async () => {
    const { client, latest } = setup();
    client.connect();

    await expect(client.joinProject('p1')).resolves.toEqual({ ok: false, code: 'NOT_CONNECTED' });
    expect(latest().emittedEvents('project.join')).toHaveLength(0);

    latest().simulateConnect();
    expect(latest().emittedEvents('project.join')).toHaveLength(1);
  });

  it('forgets a room the server refused', async () => {
    const { client, latest } = setup();
    client.connect();
    latest().simulateConnect();
    latest().ackFor = () => ({ ok: false, code: 'FORBIDDEN' });

    await expect(client.joinProject('p1')).resolves.toEqual({ ok: false, code: 'FORBIDDEN' });

    latest().simulateDisconnect();
    latest().simulateConnect();
    expect(latest().emittedEvents('project.join')).toHaveLength(1); // not retried
  });

  it('times out when the server never acknowledges', async () => {
    const { client, latest } = setup();
    client.connect();
    latest().simulateConnect();
    latest().emit = () => latest(); // swallow the join: no ack ever arrives

    await expect(client.joinProject('p1')).resolves.toEqual({ ok: false, code: 'TIMEOUT' });
  });

  it('re-joins remembered rooms and fires onReconnect on reconnect, but not on first connect', async () => {
    const { client, latest } = setup();
    const onReconnect = vi.fn();
    client.setOnReconnect(onReconnect);
    client.connect();
    latest().simulateConnect();
    await client.joinProject('p1');
    await client.joinProject('p2');
    expect(onReconnect).not.toHaveBeenCalled();

    latest().simulateDisconnect();
    latest().simulateConnect();

    const joins = latest()
      .emittedEvents('project.join')
      .map((entry) => entry.args[0]);
    expect(joins).toEqual([
      { projectId: 'p1' },
      { projectId: 'p2' },
      { projectId: 'p1' },
      { projectId: 'p2' },
    ]);
    expect(onReconnect).toHaveBeenCalledTimes(1);
  });

  it('does not re-join a room after leaveProject', async () => {
    const { client, latest } = setup();
    client.connect();
    latest().simulateConnect();
    await client.joinProject('p1');

    client.leaveProject('p1');
    latest().simulateDisconnect();
    latest().simulateConnect();

    expect(latest().emittedEvents('project.leave')).toHaveLength(1);
    expect(latest().emittedEvents('project.join')).toHaveLength(1);
  });

  it('delivers server events to subscribers until they unsubscribe', () => {
    const { client, latest } = setup();
    client.connect();
    const handler = vi.fn();
    const unsubscribe = client.subscribe('task.moved', handler);

    latest().serverEmit('task.moved', projectEvent);
    expect(handler).toHaveBeenCalledWith(projectEvent);

    unsubscribe();
    latest().serverEmit('task.moved', projectEvent);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('only delivers events of the subscribed type', () => {
    const { client, latest } = setup();
    client.connect();
    const handler = vi.fn();
    client.subscribe('task.created', handler);

    latest().serverEmit('task.moved', projectEvent);

    expect(handler).not.toHaveBeenCalled();
  });

  it('reconnects with the latest token and keeps subscriptions and rooms', async () => {
    const { client, sockets, latest, setToken } = setup();
    const handler = vi.fn();
    client.subscribe('task.moved', handler);
    client.connect();
    latest().simulateConnect();
    await client.joinProject('p1');
    const first = latest();

    setToken('token-2');
    client.reconnectWithLatestToken();

    expect(sockets).toHaveLength(2);
    expect(latest().token).toBe('token-2');
    expect(first.listenerCount('connect')).toBe(0); // old socket is fully detached
    latest().simulateConnect();
    expect(latest().emittedEvents('project.join')).toHaveLength(1);
    latest().serverEmit('task.moved', projectEvent);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('asks for a fresh token once when the server rejects the handshake, then reconnects', async () => {
    const refreshAuth = vi.fn().mockResolvedValue(true);
    const { client, sockets, latest, setToken } = setup('stale', refreshAuth);
    client.connect();
    setToken('fresh');

    latest().simulateConnectError(false);
    latest().simulateConnectError(false); // a second failure must not trigger a second refresh
    await vi.waitFor(() => expect(sockets).toHaveLength(2));

    expect(refreshAuth).toHaveBeenCalledTimes(1);
    expect(latest().token).toBe('fresh');
  });

  it('keeps showing "connecting" while socket.io is still retrying', () => {
    const { client, latest } = setup();
    client.connect();

    latest().simulateConnectError(true);

    expect(client.getState()).toBe('connecting');
  });

  it('disconnect closes the socket and forgets rooms', async () => {
    const { client, latest } = setup();
    client.connect();
    latest().simulateConnect();
    await client.joinProject('p1');
    const socket = latest();

    client.disconnect();

    expect(socket.connected).toBe(false);
    expect(client.getState()).toBe('disconnected');
    client.connect();
    latest().simulateConnect();
    expect(latest().emittedEvents('project.join')).toHaveLength(0);
  });
});
