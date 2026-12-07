import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { EventType } from '@site/shared';
import { refreshSession, tokenStore } from '@/lib/api';
import {
  RealtimeClient,
  type ConnectionState,
  type EventHandler,
  type JoinResult,
  type SocketFactory,
} from '@/lib/socket';
import { useAuth } from '@/features/auth/auth-context';

export interface SocketContextValue {
  connectionState: ConnectionState;
  joinProject: (projectId: string) => Promise<JoinResult>;
  leaveProject: (projectId: string) => void;
  /** Listen to one server event. Returns the unsubscribe function. */
  subscribe: <TPayload = unknown>(type: EventType, handler: EventHandler<TPayload>) => () => void;
  /** Re-opens the socket with the newest access token. */
  reconnectWithLatestToken: () => void;
}

export const SocketContext = createContext<SocketContextValue | null>(null);

interface SocketProviderProps {
  children: ReactNode;
  /** Tests pass a fake socket factory; production uses socket.io. */
  factory?: SocketFactory;
}

/**
 * Connects while signed in and disconnects on sign out. After a reconnect every active query is
 * invalidated, so anything missed while offline is replaced by a fresh fetch.
 */
export function SocketProvider({ children, factory }: SocketProviderProps) {
  const { status, user } = useAuth();
  const queryClient = useQueryClient();

  const clientRef = useRef<RealtimeClient | null>(null);
  clientRef.current ??= new RealtimeClient({
    factory,
    getToken: tokenStore.getAccessToken,
    refreshAuth: refreshSession,
  });
  const client = clientRef.current;

  useEffect(() => {
    client.setOnReconnect(() => void queryClient.invalidateQueries());
    return () => client.setOnReconnect(null);
  }, [client, queryClient]);

  useEffect(() => {
    if (status === 'authenticated' && user?.organizationId) client.connect();
    else client.disconnect();
    // Runs on logout (status changes) and on unmount: closes the socket and forgets the rooms.
    return () => client.disconnect();
  }, [client, status, user?.organizationId]);

  // A refreshed access token must be used for the next handshake. If the socket is currently
  // down, reconnect right away; if it is up, leave it alone and just update the stored token.
  useEffect(
    () =>
      tokenStore.subscribe(() => {
        if (status !== 'authenticated') return;
        if (client.getState() === 'disconnected') client.reconnectWithLatestToken();
        else client.updateAuthToken();
      }),
    [client, status],
  );

  const connectionState = useSyncExternalStore(client.subscribeState, client.getState);

  // The actions never change identity, so effects that depend on them do not re-run
  // every time the connection state flips.
  const actions = useMemo(
    () => ({
      joinProject: (projectId: string) => client.joinProject(projectId),
      leaveProject: (projectId: string) => client.leaveProject(projectId),
      subscribe: client.subscribe.bind(client) as SocketContextValue['subscribe'],
      reconnectWithLatestToken: () => client.reconnectWithLatestToken(),
    }),
    [client],
  );
  const value = useMemo<SocketContextValue>(
    () => ({ connectionState, ...actions }),
    [connectionState, actions],
  );

  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
}

export function useSocket(): SocketContextValue {
  const context = useContext(SocketContext);
  if (!context) throw new Error('useSocket must be used inside <SocketProvider>');
  return context;
}

/** Joins a project room while the component is mounted. */
export function useProjectRoom(projectId: string | undefined): void {
  const { joinProject, leaveProject } = useSocket();
  useEffect(() => {
    if (!projectId) return;
    void joinProject(projectId);
    return () => leaveProject(projectId);
  }, [projectId, joinProject, leaveProject]);
}

/** Subscribes to one server event for the lifetime of the component. */
export function useSocketEvent<TPayload = unknown>(
  type: EventType,
  handler: EventHandler<TPayload>,
): void {
  const { subscribe } = useSocket();
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  useEffect(
    () => subscribe<TPayload>(type, (event) => handlerRef.current(event)),
    [subscribe, type],
  );
}
