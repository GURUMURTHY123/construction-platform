/** What the rest of the server needs from a realtime transport: send an event to a room. */
export interface RealtimeEmitter {
  toRoom(room: string, event: string, data: unknown): void;
}

export const rooms = {
  user: (id: string) => `user:${id}`,
  org: (id: string) => `org:${id}`,
  project: (id: string) => `project:${id}`,
  contractor: (id: string) => `contractor:${id}`,
} as const;
