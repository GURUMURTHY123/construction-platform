import request from 'supertest';
import { createApp } from '../../src/app';
import { loadEnv } from '../../src/config/env';
import { buildContainer } from '../../src/container';
import type { ContainerOverrides } from '../../src/container';
import { BcryptHasher } from '../../src/infrastructure/auth/bcrypt-hasher';
import { ensureIndexes } from '../../src/infrastructure/db/indexes';
import { connectTestDb } from './test-db';

export const TEST_PASSWORD = 'Passw0rd!';

/**
 * A full application (real Express app, real MongoDB, real event bus) on a private database.
 * bcrypt uses 4 rounds here so tests stay fast; production uses 10.
 */
export async function startTestEnv(overrides: ContainerOverrides = {}) {
  const db = await connectTestDb();
  const env = loadEnv({
    NODE_ENV: 'test',
    MONGO_URI: db.uri,
    JWT_ACCESS_SECRET: 'test-access-secret-0123456789abcdef0123456789',
    JWT_REFRESH_SECRET: 'test-refresh-secret-0123456789abcdef0123456789',
    SEED_PASSWORD: TEST_PASSWORD,
  });
  const container = buildContainer(env, { hasher: new BcryptHasher(4), ...overrides });
  await ensureIndexes();
  const app = createApp(container);
  return {
    app,
    container,
    env,
    http: () => request(app),
    close: () => db.close(),
  };
}

export type TestEnv = Awaited<ReturnType<typeof startTestEnv>>;
