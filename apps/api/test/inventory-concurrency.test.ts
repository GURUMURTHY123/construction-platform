import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMaterial, createOrgWithUsers } from './support/factories';
import { startTestEnv } from './support/test-env';
import type { OrgFixture } from './support/factories';
import type { TestEnv } from './support/test-env';

let env: TestEnv;
let org: OrgFixture;
let scope: { organizationId: string };

const inventory = () => env.container.services.inventory;
const stock = (id: string) =>
  env.container.repositories.materials.getOrThrow(scope, id, 'Material');
const newStock = (onHand: number) =>
  createMaterial(env, org.tokens.orgAdmin, { onHand, reorderLevel: 0 });
let counter = 0;
const key = () => `test:${++counter}:${Math.random()}`;

/** Settled outcomes: how many resolved, and the error codes of the rest. */
async function settle(promises: Array<Promise<unknown>>) {
  const results = await Promise.allSettled(promises);
  return {
    ok: results.filter((r) => r.status === 'fulfilled').length,
    codes: results.flatMap((r) =>
      r.status === 'rejected' ? [(r.reason as { code: string }).code] : [],
    ),
  };
}

beforeAll(async () => {
  env = await startTestEnv();
  org = await createOrgWithUsers(env, 'inv-org');
  scope = { organizationId: org.organization.id };
});
afterAll(async () => {
  await env.close();
});

describe('reserving stock', () => {
  it('HEADLINE: 20 simultaneous single-unit requests against 10 units reserve exactly 10', async () => {
    const material = await newStock(10);
    const outcome = await settle(
      Array.from({ length: 20 }, () =>
        inventory().reserve(scope, material.id, 1, { actorId: null, uniqueKey: key() }),
      ),
    );

    expect(outcome.ok).toBe(10);
    expect(outcome.codes).toEqual(Array(10).fill('INSUFFICIENT_STOCK'));
    const after = await stock(material.id);
    expect(after).toMatchObject({ onHand: 10, reserved: 10 });
    expect((await inventory().verifyConsistency(scope, material.id)).consistent).toBe(true);
  });

  it('HEADLINE: two engineers each asking for 8 of 10 units at the same moment: exactly one succeeds', async () => {
    const material = await newStock(10);
    const results = await Promise.allSettled([
      inventory().reserve(scope, material.id, 8, {
        actorId: org.users.siteEngineer.id,
        uniqueKey: key(),
        projectId: 'p1',
      }),
      inventory().reserve(scope, material.id, 8, {
        actorId: org.users.projectManager.id,
        uniqueKey: key(),
        projectId: 'p2',
      }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const loser = results.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(loser.reason).toMatchObject({
      status: 422,
      code: 'INSUFFICIENT_STOCK',
      details: { available: 2, requested: 8 },
    });
    expect(await stock(material.id)).toMatchObject({ onHand: 10, reserved: 8 });
  });

  it('reserves exactly the available amount and then refuses one more', async () => {
    const material = await newStock(5);
    await inventory().reserve(scope, material.id, 5, { actorId: null, uniqueKey: key() });
    await expect(
      inventory().reserve(scope, material.id, 1, { actorId: null, uniqueKey: key() }),
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_STOCK', details: { available: 0 } });
  });

  it('a refused reservation changes nothing, and writes no ledger row', async () => {
    const material = await newStock(3);
    const before = await env.container.repositories.movements.count(scope, {
      materialId: material.id,
    });
    await expect(
      inventory().reserve(scope, material.id, 4, { actorId: null, uniqueKey: key() }),
    ).rejects.toBeTruthy();
    expect(await stock(material.id)).toMatchObject({ onHand: 3, reserved: 0, version: 1 });
    expect(
      await env.container.repositories.movements.count(scope, { materialId: material.id }),
    ).toBe(before);
  });

  it('answers not-found for an unknown material, another organization’s material, and a malformed id', async () => {
    const material = await newStock(5);
    await expect(
      inventory().reserve(scope, 'aaaaaaaaaaaaaaaaaaaaaaaa', 1, {
        actorId: null,
        uniqueKey: key(),
      }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      inventory().reserve(scope, 'nope', 1, { actorId: null, uniqueKey: key() }),
    ).rejects.toMatchObject({ status: 404 });
    const other = await createOrgWithUsers(env, 'inv-other');
    await expect(
      inventory().reserve({ organizationId: other.organization.id }, material.id, 1, {
        actorId: null,
        uniqueKey: key(),
      }),
    ).rejects.toMatchObject({ status: 404 });
    expect((await stock(material.id)).reserved).toBe(0);
  });
});

describe('releasing and issuing', () => {
  it('release gives units back; issue removes them from stock and from the reservation', async () => {
    const material = await newStock(20);
    await inventory().reserve(scope, material.id, 12, { actorId: null, uniqueKey: key() });
    await inventory().release(scope, material.id, 4, { actorId: null, uniqueKey: key() });
    expect(await stock(material.id)).toMatchObject({ onHand: 20, reserved: 8 });
    await inventory().issue(scope, material.id, 8, { actorId: null, uniqueKey: key() });
    expect(await stock(material.id)).toMatchObject({ onHand: 12, reserved: 0 });
    expect((await inventory().verifyConsistency(scope, material.id)).consistent).toBe(true);
  });

  it('cannot release or issue more than is reserved', async () => {
    const material = await newStock(20);
    await inventory().reserve(scope, material.id, 3, { actorId: null, uniqueKey: key() });
    await expect(
      inventory().release(scope, material.id, 4, { actorId: null, uniqueKey: key() }),
    ).rejects.toMatchObject({ status: 409, code: 'INVENTORY_INCONSISTENT' });
    await expect(
      inventory().issue(scope, material.id, 4, { actorId: null, uniqueKey: key() }),
    ).rejects.toMatchObject({ code: 'INVENTORY_INCONSISTENT' });
    expect(await stock(material.id)).toMatchObject({ onHand: 20, reserved: 3 });
  });
});

describe('idempotent operations', () => {
  it('the same operation key applies once, whether repeated one after another or all at once', async () => {
    const material = await newStock(10);
    const sameKey = `once:${material.id}`;
    await inventory().reserve(scope, material.id, 2, { actorId: null, uniqueKey: sameKey });
    await inventory().reserve(scope, material.id, 2, { actorId: null, uniqueKey: sameKey });
    expect((await stock(material.id)).reserved).toBe(2);

    const parallelKey = `parallel:${material.id}`;
    const outcome = await settle(
      Array.from({ length: 8 }, () =>
        inventory().reserve(scope, material.id, 3, { actorId: null, uniqueKey: parallelKey }),
      ),
    );
    expect(outcome.codes.filter((c) => c !== 'INSUFFICIENT_STOCK')).toEqual([]);
    expect((await stock(material.id)).reserved).toBe(5); // 2 from before + 3 once
    expect((await inventory().verifyConsistency(scope, material.id)).consistent).toBe(true);
  });

  it('releasing the same reservation twice (same key) releases it once', async () => {
    const material = await newStock(10);
    await inventory().reserve(scope, material.id, 6, { actorId: null, uniqueKey: key() });
    const releaseKey = `release:${material.id}`;
    await Promise.allSettled([
      inventory().release(scope, material.id, 6, { actorId: null, uniqueKey: releaseKey }),
      inventory().release(scope, material.id, 6, { actorId: null, uniqueKey: releaseKey }),
    ]);
    expect(await stock(material.id)).toMatchObject({ onHand: 10, reserved: 0 });
    expect((await inventory().verifyConsistency(scope, material.id)).consistent).toBe(true);
  });
});

describe('the ledger explains every change', () => {
  it('each row stores the counters right after its own change', async () => {
    const material = await newStock(10); // row 1: opening receipt
    await inventory().reserve(scope, material.id, 4, {
      actorId: 'u1',
      uniqueKey: key(),
      projectId: 'pr1',
      requestId: 'rq1',
    });
    await inventory().issue(scope, material.id, 3, { actorId: 'u1', uniqueKey: key() });
    await inventory().release(scope, material.id, 1, { actorId: 'u1', uniqueKey: key() });
    const rows = await env.container.repositories.movements.findMany(
      scope,
      { materialId: material.id },
      { createdAt: 1, _id: 1 },
    );
    expect(rows.map((r) => [r.type, r.onHandAfter, r.reservedAfter])).toEqual([
      ['RECEIPT', 10, 0],
      ['RESERVE', 10, 4],
      ['ISSUE', 7, 1],
      ['RELEASE', 7, 0],
    ]);
    expect(rows[1]).toMatchObject({ projectId: 'pr1', requestId: 'rq1', actorId: 'u1' });
  });

  it('detects counters that drifted away from the ledger', async () => {
    const material = await newStock(10);
    await env.container.repositories.materials.updatePlain(scope, material.id, { onHand: 12 }); // tampering
    const report = await inventory().verifyConsistency(scope, material.id);
    expect(report.consistent).toBe(false);
    expect(report.counters.onHand).toBe(12);
    expect(report.ledger.onHand).toBe(10);
  });
});

describe('a storm of mixed operations', () => {
  it('keeps 0 <= reserved <= onHand and counters equal to the ledger', async () => {
    const material = await newStock(50);
    const ops: Array<() => Promise<unknown>> = [];
    let seed = 7;
    const next = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
    for (let i = 0; i < 120; i++) {
      const q = 1 + next(6);
      const pick = next(5);
      const ctx = () => ({ actorId: null, uniqueKey: key() });
      if (pick === 0) ops.push(() => inventory().reserve(scope, material.id, q, ctx()));
      else if (pick === 1) ops.push(() => inventory().release(scope, material.id, q, ctx()));
      else if (pick === 2) ops.push(() => inventory().issue(scope, material.id, q, ctx()));
      else if (pick === 3) ops.push(() => inventory().receive(scope, material.id, q, ctx()));
      else ops.push(() => inventory().adjust(scope, material.id, next(2) ? q : -q, ctx()));
    }
    await Promise.allSettled(ops.map((op) => op()));

    const after = await stock(material.id);
    expect(after.reserved).toBeGreaterThanOrEqual(0);
    expect(after.reserved).toBeLessThanOrEqual(after.onHand);
    const report = await inventory().verifyConsistency(scope, material.id);
    expect(report, JSON.stringify(report)).toMatchObject({ consistent: true });
  });
});
