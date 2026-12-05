import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { loadEnv } from '../src/config/env';
import type { Env } from '../src/config/env';
import { buildContainer } from '../src/container';
import type { Container } from '../src/container';
import { BcryptHasher } from '../src/modules/auth/bcrypt-hasher';
import { ApprovalModel } from '../src/modules/approvals/approvals.schema';
import { MaterialModel } from '../src/modules/materials/materials.schema';
import { TaskModel } from '../src/modules/tasks/tasks.schema';
import { runSeeder } from '../src/seeder/run-seeder';
import type { SeedSummary } from '../src/seeder/seed-summary';
import { connectTestDb } from './support/test-db';

type TestDb = Awaited<ReturnType<typeof connectTestDb>>;

let db: TestDb;
let env: Env;
let container: Container;
let summary: SeedSummary;

// A low bcrypt cost keeps the ~25 password hashes fast; the seeded data is otherwise identical.
const fastHasher = { hasher: new BcryptHasher(4) };

beforeAll(async () => {
  db = await connectTestDb();
  env = loadEnv({
    NODE_ENV: 'test',
    MONGO_URI: db.uri,
    JWT_ACCESS_SECRET: 'test-access-secret-0123456789abcdef0123456789',
    JWT_REFRESH_SECRET: 'test-refresh-secret-0123456789abcdef0123456789',
  });
  summary = await runSeeder(env, { reset: true }, fastHasher);
  container = buildContainer(env, fastHasher);
}, 120_000);

afterAll(async () => {
  await db.close();
});

describe('demo data seeder', () => {
  it('creates at least the required amount of data', () => {
    const { counts } = summary;
    expect(counts.organizations).toBe(3);
    expect(counts.users).toBeGreaterThanOrEqual(21 + 1); // 7 per organization plus the Super Admin
    expect(counts.projects).toBeGreaterThanOrEqual(10);
    expect(counts.tasks).toBeGreaterThanOrEqual(100);
    expect(counts.contractors).toBeGreaterThanOrEqual(20);
    expect(counts.materials).toBeGreaterThanOrEqual(50);
    expect(counts.approvals).toBeGreaterThanOrEqual(30);
  });

  it('covers every approval status and every task status', async () => {
    expect((await ApprovalModel.distinct('status')).sort()).toEqual([
      'APPROVED',
      'CANCELLED',
      'PENDING',
      'REJECTED',
    ]);
    expect((await TaskModel.distinct('status')).sort()).toEqual([
      'DONE',
      'IN_PROGRESS',
      'REVIEW',
      'TODO',
    ]);
  });

  it('keeps stock counters consistent with the ledger and the open requests', async () => {
    const materials = await MaterialModel.find().lean();
    expect(materials.length).toBeGreaterThanOrEqual(50);
    for (const material of materials) {
      expect(material.onHand).toBeGreaterThanOrEqual(material.reserved);
      const check = await container.services.inventory.verifyConsistency(
        { organizationId: material.organizationId },
        String(material._id),
      );
      expect(check.consistent).toBe(true);
    }
  });

  it('lets one demo user of every role sign in through the API', async () => {
    const app = createApp(container);
    const firstOfEachRole = new Map(summary.logins.map((login) => [login.role, login]));
    expect(firstOfEachRole.size).toBe(5);
    for (const login of firstOfEachRole.values()) {
      const response = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: login.email, password: login.password });
      expect(response.status, login.email).toBe(200);
    }
  });

  it('refuses to seed again without reset', async () => {
    await expect(runSeeder(env, { reset: false }, fastHasher)).rejects.toThrow(/--reset/);
  });

  it('seeds again with reset and gets the same amount of data', async () => {
    const second = await runSeeder(env, { reset: true }, fastHasher);
    expect(second.counts).toEqual(summary.counts);
  }, 120_000);
});
