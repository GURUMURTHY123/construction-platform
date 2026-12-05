/**
 * Every write this browser makes carries an `X-Client-Mutation-Id` header, and the server echoes it
 * back in the realtime event for that write. Remembering the ids for a minute lets us ignore the
 * echo of our own change instead of applying it twice (which would flash our own card).
 */
export const MUTATION_ID_HEADER = 'X-Client-Mutation-Id';

const REMEMBER_MS = 60_000;
const recentIds = new Map<string, number>();

function randomId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  // Very old browsers only: good enough to be unique within one browser session.
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function forgetExpired(now: number): void {
  for (const [id, savedAt] of recentIds) {
    if (now - savedAt > REMEMBER_MS) recentIds.delete(id);
  }
}

/** Creates an id and remembers it as "ours". */
export function newMutationId(now = Date.now()): string {
  forgetExpired(now);
  const id = randomId();
  recentIds.set(id, now);
  return id;
}

/** Request options that tag a write with a fresh mutation id. */
export function mutationOptions(): { headers: Record<string, string> } {
  return { headers: { [MUTATION_ID_HEADER]: newMutationId() } };
}

/** True when `id` was sent by this browser within the last minute. */
export function isOwnMutation(id: unknown, now = Date.now()): boolean {
  if (typeof id !== 'string') return false;
  forgetExpired(now);
  return recentIds.has(id);
}

/** Test helper: forget everything. */
export function resetMutationIds(): void {
  recentIds.clear();
}
