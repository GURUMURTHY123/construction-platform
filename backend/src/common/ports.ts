export interface Clock {
  now(): Date;
}

export interface PasswordHasher {
  hash(plain: string): Promise<string>;
  verify(plain: string, hash: string): Promise<boolean>;
}

export interface StoragePort {
  put(key: string, data: Buffer): Promise<void>;
  exists(key: string): Promise<boolean>;
  read(key: string): NodeJS.ReadableStream;
  remove(key: string): Promise<void>;
}

export const systemClock: Clock = { now: () => new Date() };

/** Atomic per-organization counters (project codes, invoice numbers). */
export interface SequenceGenerator {
  next(organizationId: string, key: string): Promise<number>;
}
