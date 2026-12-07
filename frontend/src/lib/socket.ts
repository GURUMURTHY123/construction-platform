import { io } from 'socket.io-client';
import { EVENT_TYPES, type EventType } from '@site/shared';

export type ConnectionState = 'connected' | 'connecting' | 'disconnected';

/** What the server sends for every domain event. */
export interface DomainEvent<TPayload = unknown> {
  type: EventType;
  organizationId: string;
  projectId?: string;
  actorId: string;
  payload: TPayload;
  occurredAt: string;
}

export type EventHandler<TPayload = unknown> = (event: DomainEvent<TPayload>) => void;

export interface JoinResult {
  ok: boolean;
  code?: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- socket.io listeners take event-specific arguments
type Listener = (...args: any[]) => void;

/** The small part of a socket.io socket that we use. Tests supply a fake with the same shape. */
export interface SocketLike {
  connected: boolean;
  /** True while socket.io will keep retrying on its own. */
  active?: boolean;
  auth: unknown;
  /** socket.io's connection manager; used to notice reconnect attempts. */
  io?: { on(event: string, listener: () => void): unknown };
  on(event: string, listener: Listener): unknown;
  off(event: string, listener: Listener): unknown;
  emit(event: string, ...args: unknown[]): unknown;
  connect(): unknown;
  disconnect(): unknown;
}

/** Creates a socket for a given access token. Injectable so tests never open a real connection. */
export type SocketFactory = (token: string) => SocketLike;

export const defaultSocketFactory: SocketFactory = (token) =>
  io('/', { auth: { token }, transports: ['websocket'] });

export interface RealtimeClientOptions {
  factory?: SocketFactory;
  /** Latest access token, read every time a socket is created. */
  getToken: () => string | null;
  /** Tries to get a fresh access token (used when the server rejects the handshake). */
  refreshAuth?: () => Promise<boolean>;
  /** How long to wait for the server to acknowledge a room join. */
  joinTimeoutMs?: number;
}

/**
 * Framework-free realtime client. It owns the socket, remembers which project rooms we joined
 * and replays them after every reconnect. React code reaches it through SocketProvider.
 */
export class RealtimeClient {
  private readonly factory: SocketFactory;
  private readonly getToken: () => string | null;
  private readonly refreshAuth?: () => Promise<boolean>;
  private readonly joinTimeoutMs: number;

  private socket: SocketLike | null = null;
  private state: ConnectionState = 'disconnected';
  private hasConnectedBefore = false;
  private authRetried = false;
  private onReconnect: (() => void) | null = null;

  private readonly rooms = new Map<string, number>();
  private readonly handlers = new Map<EventType, Set<EventHandler>>();
  private readonly stateListeners = new Set<() => void>();

  constructor(options: RealtimeClientOptions) {
    this.factory = options.factory ?? defaultSocketFactory;
    this.getToken = options.getToken;
    this.refreshAuth = options.refreshAuth;
    this.joinTimeoutMs = options.joinTimeoutMs ?? 5000;
  }

  // ---- connection state (shaped for useSyncExternalStore)

  getState = (): ConnectionState => this.state;

  subscribeState = (listener: () => void): (() => void) => {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  };

  private setState(next: ConnectionState): void {
    if (this.state === next) return;
    this.state = next;
    this.stateListeners.forEach((listener) => listener());
  }

  /** Called after a reconnect so the app can refetch whatever it missed while offline. */
  setOnReconnect(callback: (() => void) | null): void {
    this.onReconnect = callback;
  }

  // ---- lifecycle

  /** Opens the connection with the current access token. Does nothing if already open. */
  connect(): void {
    if (this.socket) return;
    const token = this.getToken();
    if (!token) return;
    this.socket = this.createSocket(token);
    this.setState('connecting');
    this.socket.connect();
  }

  /** Full teardown (logout): closes the socket and forgets rooms. */
  disconnect(): void {
    this.dropSocket();
    this.rooms.clear();
    this.hasConnectedBefore = false;
    this.authRetried = false;
    this.setState('disconnected');
  }

  /**
   * Replaces the socket with one that handshakes using the latest access token. The handshake
   * token is only checked when connecting, so after a refresh a reconnect must use the new one.
   * Rooms are remembered, so they are re-joined as soon as the new socket connects.
   */
  reconnectWithLatestToken(): void {
    const token = this.getToken();
    this.dropSocket();
    if (!token) {
      this.setState('disconnected');
      return;
    }
    this.socket = this.createSocket(token);
    this.setState('connecting');
    this.socket.connect();
  }

  /** Keeps an existing socket's future handshakes current without interrupting it. */
  updateAuthToken(): void {
    const token = this.getToken();
    if (this.socket && token) this.socket.auth = { token };
  }

  private createSocket(token: string): SocketLike {
    const socket = this.factory(token);
    socket.on('connect', this.handleConnect);
    socket.on('disconnect', this.handleDisconnect);
    socket.on('connect_error', this.handleConnectError);
    socket.io?.on('reconnect_attempt', this.handleReconnectAttempt);
    // One dispatcher per event type; handlers come and go without touching the socket.
    for (const type of EVENT_TYPES) socket.on(type, this.dispatchers[type]);
    return socket;
  }

  private dropSocket(): void {
    const socket = this.socket;
    if (!socket) return;
    socket.off('connect', this.handleConnect);
    socket.off('disconnect', this.handleDisconnect);
    socket.off('connect_error', this.handleConnectError);
    for (const type of EVENT_TYPES) socket.off(type, this.dispatchers[type]);
    socket.disconnect();
    this.socket = null;
  }

  private readonly handleConnect = (): void => {
    this.setState('connected');
    this.authRetried = false;
    for (const projectId of this.rooms.keys()) void this.emitJoin(projectId);
    // The first connect is not a "re"connect: there is nothing we could have missed yet.
    if (this.hasConnectedBefore) this.onReconnect?.();
    this.hasConnectedBefore = true;
  };

  private readonly handleDisconnect = (): void => {
    this.setState('disconnected');
  };

  private readonly handleReconnectAttempt = (): void => {
    this.setState('connecting');
  };

  private readonly handleConnectError = (): void => {
    const socket = this.socket;
    if (!socket) return;
    if (socket.active) {
      this.setState('connecting');
      return;
    }
    this.setState('disconnected');
    // socket.io gives up when the server rejects the handshake (for example an expired token).
    // Try once to get a fresh token and reconnect with it.
    if (this.refreshAuth && !this.authRetried) {
      this.authRetried = true;
      void this.refreshAuth().then((ok) => {
        if (ok && this.socket === socket) this.reconnectWithLatestToken();
      });
    }
  };

  // ---- rooms

  /**
   * Joins a project room. The room is remembered and re-joined after reconnects. When the socket
   * is not connected yet, resolves { ok: false, code: 'NOT_CONNECTED' } and joins once it is.
   */
  joinProject(projectId: string): Promise<JoinResult> {
    const current = this.rooms.get(projectId) ?? 0;
    this.rooms.set(projectId, current + 1);
    if (!this.socket?.connected) {
      return Promise.resolve({ ok: false, code: 'NOT_CONNECTED' });
    }
    return this.emitJoin(projectId);
  }

  leaveProject(projectId: string): void {
    const current = this.rooms.get(projectId);
    if (!current) return;
    if (current === 1) {
      this.rooms.delete(projectId);
      if (this.socket?.connected) this.socket.emit('project.leave', { projectId });
    } else {
      this.rooms.set(projectId, current - 1);
    }
  }

  private emitJoin(projectId: string): Promise<JoinResult> {
    const socket = this.socket;
    if (!socket) return Promise.resolve({ ok: false, code: 'NOT_CONNECTED' });
    return new Promise<JoinResult>((resolve) => {
      const timer = setTimeout(() => resolve({ ok: false, code: 'TIMEOUT' }), this.joinTimeoutMs);
      socket.emit('project.join', { projectId }, (ack?: JoinResult) => {
        clearTimeout(timer);
        const result = ack ?? { ok: true };
        // A room the server refused (no access, deleted) should not be retried forever.
        if (!result.ok) this.rooms.delete(projectId);
        resolve(result);
      });
    });
  }

  // ---- events

  /** Listens for one server event type. Returns the function that stops listening. */
  subscribe<TPayload = unknown>(type: EventType, handler: EventHandler<TPayload>): () => void {
    const set = this.handlers.get(type) ?? new Set<EventHandler>();
    set.add(handler as EventHandler);
    this.handlers.set(type, set);
    return () => {
      set.delete(handler as EventHandler);
    };
  }

  private readonly dispatchers = Object.fromEntries(
    EVENT_TYPES.map((type) => [
      type,
      (event: DomainEvent) => {
        this.handlers.get(type)?.forEach((handler) => handler(event));
      },
    ]),
  ) as Record<EventType, (event: DomainEvent) => void>;
}
