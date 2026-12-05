import type { SocketLike } from '@/lib/socket';

type Listener = (...args: unknown[]) => void;

interface Emitted {
  event: string;
  args: unknown[];
}

/**
 * An in-memory stand-in for a socket.io socket. Tests drive the "server" side with
 * simulateConnect / serverEmit and read what the client sent from `emitted`.
 */
export class FakeSocket implements SocketLike {
  connected = false;
  active = false;
  auth: unknown;
  readonly emitted: Emitted[] = [];
  /** How the fake server answers acknowledgements, keyed by event name. */
  ackFor: (event: string, payload: unknown) => unknown = () => ({ ok: true });
  private readonly listeners = new Map<string, Set<Listener>>();

  constructor(public readonly token: string) {
    this.auth = { token };
  }

  on(event: string, listener: Listener) {
    const set = this.listeners.get(event) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(event, set);
    return this;
  }

  off(event: string, listener: Listener) {
    this.listeners.get(event)?.delete(listener);
    return this;
  }

  emit(event: string, ...args: unknown[]) {
    this.emitted.push({ event, args });
    const last = args[args.length - 1];
    if (typeof last === 'function') (last as (ack: unknown) => void)(this.ackFor(event, args[0]));
    return this;
  }

  connect() {
    return this;
  }

  disconnect() {
    this.connected = false;
    return this;
  }

  // ---- test helpers

  listenerCount(event: string): number {
    return this.listeners.get(event)?.size ?? 0;
  }

  emittedEvents(event: string): Emitted[] {
    return this.emitted.filter((entry) => entry.event === event);
  }

  simulateConnect() {
    this.connected = true;
    this.fire('connect');
  }

  simulateDisconnect() {
    this.connected = false;
    this.fire('disconnect', 'transport close');
  }

  simulateConnectError(active: boolean) {
    this.active = active;
    this.fire('connect_error', new Error('xhr poll error'));
  }

  /** Delivers a server event to the client. */
  serverEmit(event: string, payload: unknown) {
    this.fire(event, payload);
  }

  private fire(event: string, ...args: unknown[]) {
    this.listeners.get(event)?.forEach((listener) => listener(...args));
  }
}

/** A factory that remembers every socket it created, newest last. */
export function createFakeSocketFactory() {
  const sockets: FakeSocket[] = [];
  const factory = (token: string) => {
    const socket = new FakeSocket(token);
    sockets.push(socket);
    return socket;
  };
  return { factory, sockets, latest: () => sockets[sockets.length - 1]! };
}
