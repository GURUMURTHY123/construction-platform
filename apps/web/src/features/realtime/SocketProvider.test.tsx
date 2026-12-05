import { act, render, screen } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { AuthContext } from '@/features/auth/auth-context';
import { tokenStore } from '@/lib/api';
import { createFakeSocketFactory } from '@/test/fake-socket';
import { createTestQueryClient, makeAuthValue, makeUser } from '@/test/utils';
import { SocketProvider, useSocket, useSocketEvent } from './SocketProvider';

function Probe({ onEvent }: { onEvent?: (payload: unknown) => void }) {
  const { connectionState, joinProject } = useSocket();
  useSocketEvent('task.created', (event) => onEvent?.(event.payload));
  return (
    <div>
      <p>state: {connectionState}</p>
      <button onClick={() => void joinProject('p1')}>join</button>
    </div>
  );
}

function renderProvider(authenticated: boolean, onEvent?: (payload: unknown) => void) {
  const fake = createFakeSocketFactory();
  const queryClient = createTestQueryClient();
  const tree = (isAuthenticated: boolean) => (
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={makeAuthValue(isAuthenticated ? makeUser() : null)}>
        <SocketProvider factory={fake.factory}>
          <Probe onEvent={onEvent} />
        </SocketProvider>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
  const view = render(tree(authenticated));
  return { ...fake, queryClient, rerenderAuth: (value: boolean) => view.rerender(tree(value)) };
}

describe('SocketProvider', () => {
  it('stays disconnected while signed out', () => {
    tokenStore.set('access-1', 'refresh-1');
    const { sockets } = renderProvider(false);

    expect(sockets).toHaveLength(0);
    expect(screen.getByText('state: disconnected')).toBeInTheDocument();
  });

  it('connects with the access token once authenticated and disconnects on sign out', () => {
    tokenStore.set('access-1', 'refresh-1');
    const { sockets, latest, rerenderAuth } = renderProvider(false);

    rerenderAuth(true);
    expect(sockets).toHaveLength(1);
    expect(latest().token).toBe('access-1');
    act(() => latest().simulateConnect());
    expect(screen.getByText('state: connected')).toBeInTheDocument();

    rerenderAuth(false);
    expect(latest().connected).toBe(false);
    expect(screen.getByText('state: disconnected')).toBeInTheDocument();
  });

  it('invalidates active queries after a reconnect so missed events are refetched', () => {
    tokenStore.set('access-1', 'refresh-1');
    const { latest, queryClient } = renderProvider(true);
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    act(() => latest().simulateConnect());
    expect(invalidate).not.toHaveBeenCalled();

    act(() => latest().simulateDisconnect());
    act(() => latest().simulateConnect());
    expect(invalidate).toHaveBeenCalledTimes(1);
  });

  it('delivers events to useSocketEvent handlers and re-joins rooms on reconnect', async () => {
    tokenStore.set('access-1', 'refresh-1');
    const onEvent = vi.fn();
    const { latest } = renderProvider(true, onEvent);
    act(() => latest().simulateConnect());

    act(() => latest().serverEmit('task.created', { type: 'task.created', payload: { id: 't1' } }));
    expect(onEvent).toHaveBeenCalledWith({ id: 't1' });

    act(() => screen.getByRole('button', { name: 'join' }).click());
    act(() => latest().simulateDisconnect());
    act(() => latest().simulateConnect());
    expect(latest().emittedEvents('project.join')).toHaveLength(2);
  });

  it('reconnects with the new token when a refresh happens while disconnected', () => {
    tokenStore.set('access-1', 'refresh-1');
    const { sockets, latest } = renderProvider(true);
    act(() => latest().simulateConnect());
    act(() => latest().simulateDisconnect());

    act(() => tokenStore.set('access-2', 'refresh-2'));

    expect(sockets).toHaveLength(2);
    expect(latest().token).toBe('access-2');
  });

  it('only updates the handshake token, without dropping a live socket', () => {
    tokenStore.set('access-1', 'refresh-1');
    const { sockets, latest } = renderProvider(true);
    act(() => latest().simulateConnect());

    act(() => tokenStore.set('access-2', 'refresh-2'));

    expect(sockets).toHaveLength(1);
    expect(latest().auth).toEqual({ token: 'access-2' });
    expect(latest().connected).toBe(true);
  });
});
