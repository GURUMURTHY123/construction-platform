import { Types } from 'mongoose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MaterialModel } from '../src/modules/materials/materials.schema';
import { StockMovementModel } from '../src/modules/materials/materials.schema';
import { bearer, createMaterial, createOrgWithUsers, materialBody } from './support/factories';
import { startTestEnv } from './support/test-env';
import type { OrgFixture } from './support/factories';
import type { TestEnv } from './support/test-env';

let env: TestEnv;
let orgA: OrgFixture;
let orgB: OrgFixture;

const admin = () => bearer(orgA.tokens.orgAdmin);
const pm = () => bearer(orgA.tokens.projectManager);
const engineer = () => bearer(orgA.tokens.siteEngineer);

beforeAll(async () => {
  env = await startTestEnv();
  orgA = await createOrgWithUsers(env, 'mat-a');
  orgB = await createOrgWithUsers(env, 'mat-b');
});
afterAll(async () => {
  await env.close();
});

describe('catalogue permissions', () => {
  const cases: Array<
    [string, 'orgAdmin' | 'projectManager' | 'siteEngineer' | 'contractor', number, number]
  > = [
    ['ORG_ADMIN', 'orgAdmin', 200, 201],
    ['PROJECT_MANAGER', 'projectManager', 200, 201],
    ['SITE_ENGINEER (read only)', 'siteEngineer', 200, 403],
    ['CONTRACTOR', 'contractor', 403, 403],
  ];
  for (const [label, who, readStatus, writeStatus] of cases) {
    it(`${label}: list ${readStatus}, create ${writeStatus}`, async () => {
      const token = orgA.tokens[who];
      expect((await env.http().get('/api/v1/materials').set(bearer(token))).status).toBe(
        readStatus,
      );
      expect(
        (await env.http().post('/api/v1/materials').set(bearer(token)).send(materialBody())).status,
      ).toBe(writeStatus);
    });
  }

  it('answers 401 without a token', async () => {
    expect((await env.http().get('/api/v1/materials')).status).toBe(401);
  });
});

describe('creating materials', () => {
  it('creates a material and records the opening stock as a receipt in the ledger', async () => {
    const res = await env
      .http()
      .post('/api/v1/materials')
      .set(admin())
      .send(materialBody({ sku: 'cem-opc-53', onHand: 250 }));
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      sku: 'CEM-OPC-53',
      onHand: 250,
      reserved: 0,
      available: 250,
      lowStock: false,
      version: 1,
    });

    const movements = await env
      .http()
      .get(`/api/v1/materials/${res.body.id}/movements`)
      .set(admin());
    expect(movements.body.data).toHaveLength(1);
    expect(movements.body.data[0]).toMatchObject({
      type: 'RECEIPT',
      quantity: 250,
      onHandAfter: 250,
      reservedAfter: 0,
      reason: 'Opening stock',
    });
  });

  it('creates an item with no opening stock without a ledger row', async () => {
    const res = await env
      .http()
      .post('/api/v1/materials')
      .set(admin())
      .send(materialBody({ onHand: 0 }));
    expect(res.status).toBe(201);
    expect(
      (await env.http().get(`/api/v1/materials/${res.body.id}/movements`).set(admin())).body.total,
    ).toBe(0);
  });

  it('rejects a duplicate SKU in the same organization, even two at once, but allows it elsewhere', async () => {
    const sku = 'DUP-SKU-1';
    const both = await Promise.all([
      env.http().post('/api/v1/materials').set(admin()).send(materialBody({ sku })),
      env.http().post('/api/v1/materials').set(admin()).send(materialBody({ sku })),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(both.find((r) => r.status === 409)!.body.error.code).toBe('SKU_TAKEN');
    expect(
      (
        await env
          .http()
          .post('/api/v1/materials')
          .set(bearer(orgB.tokens.orgAdmin))
          .send(materialBody({ sku }))
      ).status,
    ).toBe(201);
  });

  it('validates the body, including fractional and negative quantities', async () => {
    const bad = [
      { sku: 'x' },
      { sku: 'bad sku!' },
      { name: 'x' },
      { unit: 'FURLONG' },
      { unitCost: -1 },
      { onHand: -1 },
      { onHand: 1.5 },
      { reorderLevel: 2.5 },
      { onHand: 'many' },
    ];
    for (const over of bad) {
      const res = await env.http().post('/api/v1/materials').set(admin()).send(materialBody(over));
      expect(res.status, JSON.stringify(over)).toBe(400);
    }
  });

  it('rounds the unit cost to two decimals', async () => {
    const res = await env
      .http()
      .post('/api/v1/materials')
      .set(admin())
      .send(materialBody({ unitCost: 10.999 }));
    expect(res.body.unitCost).toBe(11);
  });
});

describe('editing materials', () => {
  it('updates descriptive fields with the version, and refuses to edit stock counts directly', async () => {
    const material = await createMaterial(env, orgA.tokens.orgAdmin);
    const res = await env
      .http()
      .patch(`/api/v1/materials/${material.id}`)
      .set(pm())
      .send({ version: material.version, name: 'Cement OPC 53', unitCost: 400, reorderLevel: 25 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      name: 'Cement OPC 53',
      unitCost: 400,
      reorderLevel: 25,
      version: material.version + 1,
    });

    for (const extra of [{ onHand: 9999 }, { reserved: 0 }, { sku: 'NEW-SKU' }, { unit: 'BOX' }]) {
      const bad = await env
        .http()
        .patch(`/api/v1/materials/${material.id}`)
        .set(pm())
        .send({ version: res.body.version, name: 'Still valid', ...extra });
      expect(bad.status, JSON.stringify(extra)).toBe(400);
    }
  });

  it('answers a stale version with 409 and the current material', async () => {
    const material = await createMaterial(env, orgA.tokens.orgAdmin);
    await env
      .http()
      .patch(`/api/v1/materials/${material.id}`)
      .set(pm())
      .send({ version: material.version, name: 'First edit' });
    const stale = await env
      .http()
      .patch(`/api/v1/materials/${material.id}`)
      .set(pm())
      .send({ version: material.version, name: 'Second edit' });
    expect(stale.status).toBe(409);
    expect(stale.body.error.details.current).toMatchObject({ name: 'First edit' });
  });

  it('engineers cannot edit', async () => {
    const material = await createMaterial(env, orgA.tokens.orgAdmin);
    expect(
      (
        await env
          .http()
          .patch(`/api/v1/materials/${material.id}`)
          .set(engineer())
          .send({ version: material.version, name: 'Engineer edit' })
      ).status,
    ).toBe(403);
  });
});

describe('deliveries and adjustments', () => {
  it('a delivery adds stock and is recorded', async () => {
    const material = await createMaterial(env, orgA.tokens.orgAdmin, { onHand: 10 });
    const res = await env
      .http()
      .post(`/api/v1/materials/${material.id}/receive`)
      .set(pm())
      .send({ quantity: 40, reference: 'PO-1042' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ onHand: 50, available: 50 });
    const movements = (
      await env.http().get(`/api/v1/materials/${material.id}/movements?type=RECEIPT`).set(pm())
    ).body.data;
    expect(movements[0]).toMatchObject({
      quantity: 40,
      reason: 'Delivery PO-1042',
      onHandAfter: 50,
    });
  });

  it('a manual correction needs a reason, may be negative, and cannot dip below what is reserved', async () => {
    const material = await createMaterial(env, orgA.tokens.orgAdmin, { onHand: 10 });
    const down = await env
      .http()
      .post(`/api/v1/materials/${material.id}/adjust`)
      .set(pm())
      .send({ delta: -3, reason: 'Damaged in storage' });
    expect(down.body.onHand).toBe(7);

    await env.container.services.inventory.reserve(
      { organizationId: orgA.organization.id },
      material.id,
      5,
      { actorId: null, uniqueKey: `t:${material.id}:1` },
    );
    const tooFar = await env
      .http()
      .post(`/api/v1/materials/${material.id}/adjust`)
      .set(pm())
      .send({ delta: -3, reason: 'Recount lower' });
    expect(tooFar.status).toBe(422);
    expect(tooFar.body.error.code).toBe('STOCK_BELOW_RESERVED');
    expect(tooFar.body.error.details).toMatchObject({ onHand: 7, reserved: 5 });
    expect(
      (
        await env
          .http()
          .post(`/api/v1/materials/${material.id}/adjust`)
          .set(pm())
          .send({ delta: -2, reason: 'Exactly the free amount' })
      ).status,
    ).toBe(200);
  });

  it('rejects zero, fractional or reasonless adjustments and non-positive deliveries', async () => {
    const material = await createMaterial(env, orgA.tokens.orgAdmin);
    for (const body of [
      { delta: 0, reason: 'No change' },
      { delta: 1.5, reason: 'Half a bag' },
      { delta: 5 },
      { delta: 5, reason: 'ab' },
    ]) {
      expect(
        (await env.http().post(`/api/v1/materials/${material.id}/adjust`).set(pm()).send(body))
          .status,
      ).toBe(400);
    }
    for (const body of [{ quantity: 0 }, { quantity: -5 }, { quantity: 2.5 }]) {
      expect(
        (await env.http().post(`/api/v1/materials/${material.id}/receive`).set(pm()).send(body))
          .status,
      ).toBe(400);
    }
  });

  it('engineers cannot receive or adjust stock', async () => {
    const material = await createMaterial(env, orgA.tokens.orgAdmin);
    expect(
      (
        await env
          .http()
          .post(`/api/v1/materials/${material.id}/receive`)
          .set(engineer())
          .send({ quantity: 5 })
      ).status,
    ).toBe(403);
    expect(
      (
        await env
          .http()
          .post(`/api/v1/materials/${material.id}/adjust`)
          .set(engineer())
          .send({ delta: 5, reason: 'Sneaky top-up' })
      ).status,
    ).toBe(403);
  });
});

describe('listing materials', () => {
  it('filters, searches, sorts and paginates', async () => {
    const org = await createOrgWithUsers(env, 'mat-list');
    const as = bearer(org.tokens.orgAdmin);
    const items = [
      {
        sku: 'STL-12',
        name: 'Steel rebar 12mm',
        unit: 'KILOGRAM',
        supplier: 'Tata Steel',
        onHand: 500,
        reorderLevel: 100,
      },
      {
        sku: 'STL-16',
        name: 'Steel rebar 16mm',
        unit: 'KILOGRAM',
        supplier: 'Tata Steel',
        onHand: 40,
        reorderLevel: 100,
      },
      {
        sku: 'BRK-RED',
        name: 'Red clay bricks',
        unit: 'PIECE',
        supplier: 'Local Kiln',
        onHand: 9000,
        reorderLevel: 2000,
      },
      {
        sku: 'SND-FINE',
        name: 'River sand',
        unit: 'CUBIC_FEET',
        supplier: 'Local Kiln',
        onHand: 5,
        reorderLevel: 50,
      },
      {
        sku: 'PNT-WHT',
        name: 'White emulsion',
        unit: 'LITER',
        supplier: 'Asian Colours',
        onHand: 80,
        reorderLevel: 20,
      },
    ];
    for (const item of items)
      await createMaterial(env, org.tokens.orgAdmin, { unitCost: 10, ...item });

    expect((await env.http().get('/api/v1/materials?limit=100').set(as)).body.total).toBe(5);
    const low = await env.http().get('/api/v1/materials?lowStock=true&sort=sku:asc').set(as);
    expect(low.body.data.map((m: any) => m.sku)).toEqual(['SND-FINE', 'STL-16']);
    expect(
      (await env.http().get('/api/v1/materials?supplier=Local%20Kiln').set(as)).body.total,
    ).toBe(2);
    expect((await env.http().get('/api/v1/materials?unit=KILOGRAM').set(as)).body.total).toBe(2);
    expect((await env.http().get('/api/v1/materials?q=rebar').set(as)).body.total).toBe(2);
    expect((await env.http().get('/api/v1/materials?q=BRK-RED').set(as)).body.total).toBe(1);

    const p1 = await env.http().get('/api/v1/materials?limit=2&page=1&sort=name:asc').set(as);
    const p2 = await env.http().get('/api/v1/materials?limit=2&page=2&sort=name:asc').set(as);
    const p3 = await env.http().get('/api/v1/materials?limit=2&page=3&sort=name:asc').set(as);
    const names = [...p1.body.data, ...p2.body.data, ...p3.body.data].map((m: any) => m.name);
    expect(names).toEqual([...names].sort());
    expect(new Set(names).size).toBe(5);
    expect(
      (await env.http().get('/api/v1/materials?sort=onHand:desc').set(as)).body.data[0].sku,
    ).toBe('BRK-RED');
    expect((await env.http().get('/api/v1/materials?sort=secret:asc').set(as)).status).toBe(400);
  });

  it('shows the available quantity and lowStock flag derived from reserved stock', async () => {
    const material = await createMaterial(env, orgA.tokens.orgAdmin, {
      onHand: 30,
      reorderLevel: 10,
    });
    await env.container.services.inventory.reserve(
      { organizationId: orgA.organization.id },
      material.id,
      25,
      { actorId: null, uniqueKey: `t:${material.id}:low` },
    );
    const res = await env.http().get(`/api/v1/materials/${material.id}`).set(engineer());
    expect(res.body).toMatchObject({ onHand: 30, reserved: 25, available: 5, lowStock: true });
  });
});

describe('organization isolation and integrity', () => {
  it('never lets organization B see or change organization A materials (404)', async () => {
    const material = await createMaterial(env, orgA.tokens.orgAdmin, {
      name: 'Secret supplier cement',
    });
    const asB = bearer(orgB.tokens.orgAdmin);
    for (const [method, path, body] of [
      ['get', `/api/v1/materials/${material.id}`, undefined],
      ['patch', `/api/v1/materials/${material.id}`, { version: 1, name: 'Hijacked name' }],
      ['post', `/api/v1/materials/${material.id}/receive`, { quantity: 5 }],
      ['post', `/api/v1/materials/${material.id}/adjust`, { delta: 5, reason: 'Hijack stock' }],
      ['get', `/api/v1/materials/${material.id}/movements`, undefined],
    ] as const) {
      const pending = env.http()[method](path);
      const res = await pending.set(asB).send(body as object);
      expect(res.status, `${method} ${path}`).toBe(404);
    }
    expect((await env.http().get('/api/v1/materials?q=Secret').set(asB)).body.total).toBe(0);
    expect(
      (await env.http().get(`/api/v1/materials/${material.id}`).set(admin())).body.onHand,
    ).toBe(100);
  });

  it('the database itself refuses stock numbers that break the invariant', async () => {
    const material = await createMaterial(env, orgA.tokens.orgAdmin, { onHand: 10 });
    await expect(
      MaterialModel.collection.updateOne(
        { _id: new Types.ObjectId(material.id) },
        { $set: { reserved: 11 } },
      ),
    ).rejects.toMatchObject({ code: 121 });
    await expect(
      MaterialModel.collection.updateOne(
        { _id: new Types.ObjectId(material.id) },
        { $set: { reserved: -1 } },
      ),
    ).rejects.toMatchObject({ code: 121 });
    expect(
      (await env.http().get(`/api/v1/materials/${material.id}`).set(admin())).body.reserved,
    ).toBe(0);
  });

  it('the stock ledger cannot be rewritten', async () => {
    const material = await createMaterial(env, orgA.tokens.orgAdmin);
    await expect(StockMovementModel.updateMany({}, { $set: { quantity: 1 } })).rejects.toThrow(
      /append-only/,
    );
    await expect(StockMovementModel.deleteMany({ materialId: material.id })).rejects.toThrow(
      /append-only/,
    );
  });

  it('records manual stock changes in the audit trail', async () => {
    const material = await createMaterial(env, orgA.tokens.orgAdmin);
    await env
      .http()
      .post(`/api/v1/materials/${material.id}/adjust`)
      .set(pm())
      .send({ delta: -1, reason: 'Counted again' });
    const rows = await env.container.repositories.audit.findMany(
      { organizationId: orgA.organization.id },
      { resourceId: material.id },
    );
    expect(rows.map((r) => r.summary).some((s) => s.startsWith('Adjusted stock of'))).toBe(true);
  });
});
