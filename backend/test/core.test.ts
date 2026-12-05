import express from 'express';
import mongoose, { Schema } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { loadEnv } from '../src/config/env';
import { AppError, conflict, notFound } from '../src/common/errors';
import { errorHandler } from '../src/common/http/error-handler';
import { requestId } from '../src/common/http/request-id';
import { validate } from '../src/common/http/validate';
import { toPageRequest } from '../src/common/pagination';
import { TenantRepository } from '../src/common/tenant-repository';
import { InMemoryEventBus } from '../src/common/in-memory-event-bus';
import { connectTestDb } from './support/test-db';

const goodEnv = {
  MONGO_URI: 'mongodb://localhost/x',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
};

describe('loadEnv', () => {
  it('applies defaults to a minimal valid environment', () => {
    const env = loadEnv(goodEnv);
    expect(env.PORT).toBe(4000);
    expect(env.REFRESH_TOKEN_TTL_DAYS).toBe(7);
  });

  it('rejects short secrets and a missing database uri, naming each problem', () => {
    expect(() =>
      loadEnv({ JWT_ACCESS_SECRET: 'short', JWT_REFRESH_SECRET: 'b'.repeat(32) }),
    ).toThrow(/MONGO_URI[\s\S]*JWT_ACCESS_SECRET/);
  });

  it('rejects a port outside 0-65535', () => {
    expect(() => loadEnv({ ...goodEnv, PORT: '70000' })).toThrow(/PORT/);
  });
});

describe('toPageRequest', () => {
  it('uses the default sort and parses field:dir', () => {
    expect(toPageRequest({ page: 1, limit: 20 }, ['name'], 'name:asc').sort).toEqual({ name: 1 });
    expect(toPageRequest({ page: 2, limit: 5, sort: 'name:desc' }, ['name'], 'name:asc')).toEqual({
      page: 2,
      limit: 5,
      sort: { name: -1 },
    });
  });

  it('refuses a sort field that is not allow-listed', () => {
    expect(() =>
      toPageRequest({ page: 1, limit: 20, sort: 'secret:asc' }, ['name'], 'name:asc'),
    ).toThrow(expect.objectContaining({ status: 400, code: 'INVALID_SORT' }));
  });
});

describe('InMemoryEventBus', () => {
  const base = { organizationId: 'org', actorId: 'u', payload: {} };

  it('delivers to specific and wildcard subscribers and stamps the time', async () => {
    const bus = new InMemoryEventBus();
    const specific = vi.fn();
    const all = vi.fn();
    bus.subscribe('task.created', specific);
    bus.subscribe('*', all);
    await bus.publish({ ...base, type: 'task.created' });
    await bus.publish({ ...base, type: 'task.updated' });
    expect(specific).toHaveBeenCalledTimes(1);
    expect(all).toHaveBeenCalledTimes(2);
    expect(specific.mock.calls[0]![0].occurredAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('stops delivering after unsubscribe', async () => {
    const bus = new InMemoryEventBus();
    const handler = vi.fn();
    const off = bus.subscribe('task.created', handler);
    off();
    await bus.publish({ ...base, type: 'task.created' });
    expect(handler).not.toHaveBeenCalled();
  });

  it('keeps going when a handler throws, and does not fail the publisher', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const bus = new InMemoryEventBus();
    const after = vi.fn();
    bus.subscribe('task.created', () => {
      throw new Error('boom');
    });
    bus.subscribe('task.created', after);
    await expect(bus.publish({ ...base, type: 'task.created' })).resolves.toBeUndefined();
    expect(after).toHaveBeenCalledTimes(1);
    quiet.mockRestore();
  });
});

describe('error handler', () => {
  const app = express();
  app.use(requestId, express.json());
  app.get('/app-error', () => {
    throw conflict('SOME_CODE', 'conflict happened', { x: 1 });
  });
  app.get('/not-found', () => {
    throw notFound('Widget');
  });
  app.get('/async-throw', async () => {
    // Express 5 sends a rejected async handler to the error handler on its own.
    throw new AppError(418, 'TEAPOT', 'short and stout');
  });
  app.get('/bug', () => {
    throw new Error('secret internal detail /etc/passwd');
  });
  app.post(
    '/validated',
    validate({ body: z.object({ n: z.number().int().positive() }) }),
    (req, res) => {
      res.json(req.body);
    },
  );
  app.use(errorHandler);

  it('maps AppError to its status, code, message and details', async () => {
    const res = await request(app).get('/app-error');
    expect(res.status).toBe(409);
    expect(res.body.error).toEqual({
      code: 'SOME_CODE',
      message: 'conflict happened',
      details: { x: 1 },
    });
  });

  it('answers 404 with the resource name', async () => {
    const res = await request(app).get('/not-found');
    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe('Widget not found');
  });

  it('sends errors thrown inside async handlers to the error handler', async () => {
    const res = await request(app).get('/async-throw');
    expect(res.status).toBe(418);
  });

  it('maps zod failures to 400 VALIDATION_ERROR with the offending paths', async () => {
    const res = await request(app).post('/validated').send({ n: 'x' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details[0].path).toBe('n');
  });

  it('answers malformed JSON with 400 INVALID_JSON', async () => {
    const res = await request(app)
      .post('/validated')
      .set('content-type', 'application/json')
      .send('{"n":');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  it('hides internals of unexpected errors and returns a request id', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await request(app).get('/bug').set('x-request-id', 'req-123');
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(res.body)).not.toMatch(/passwd|secret/);
    expect(res.body.error.message).toContain('req-123');
    quiet.mockRestore();
  });
});

describe('TenantRepository', () => {
  interface Widget {
    organizationId: string;
    name: string;
    rank: number;
    version: number;
  }
  const WidgetModel = mongoose.model(
    'CoreTestWidget',
    new Schema({
      organizationId: { type: String, required: true, index: true },
      name: String,
      rank: Number,
      version: { type: Number, default: 0 },
    }),
  );
  class WidgetRepository extends TenantRepository<Widget> {
    constructor() {
      super(WidgetModel);
    }
  }
  const repo = new WidgetRepository();
  const orgA = { organizationId: 'org-a' };
  const orgB = { organizationId: 'org-b' };
  let db: Awaited<ReturnType<typeof connectTestDb>>;

  beforeAll(async () => {
    db = await connectTestDb();
  });
  afterAll(async () => {
    await db.close();
  });

  it('stamps the organization on insert and ignores one supplied by the caller', async () => {
    const widget = await repo.insert(orgA, { name: 'w1', rank: 1, organizationId: 'org-b' });
    expect(widget.organizationId).toBe('org-a');
    expect(typeof widget.id).toBe('string');
    expect(widget).not.toHaveProperty('_id');
  });

  it('never returns another organization’s row, by id or by filter', async () => {
    const mine = await repo.insert(orgA, { name: 'private', rank: 2 });
    expect(await repo.findById(orgB, mine.id)).toBeNull();
    expect(await repo.findOne(orgB, { name: 'private' })).toBeNull();
    expect(await repo.findById(orgA, mine.id)).not.toBeNull();
    await expect(repo.getOrThrow(orgB, mine.id, 'Widget')).rejects.toMatchObject({ status: 404 });
  });

  it('returns null for malformed ids instead of throwing a cast error', async () => {
    expect(await repo.findById(orgA, 'not-an-id')).toBeNull();
    expect(await repo.deleteById(orgA, 'not-an-id')).toBe(false);
  });

  it('does not delete another organization’s row', async () => {
    const row = await repo.insert(orgA, { name: 'keep', rank: 3 });
    expect(await repo.deleteById(orgB, row.id)).toBe(false);
    expect(await repo.deleteById(orgA, row.id)).toBe(true);
  });

  it('pages with stable ordering, correct totals and sort direction', async () => {
    for (let i = 0; i < 25; i++) await repo.insert(orgB, { name: `p${i}`, rank: i % 5 });
    const first = await repo.page(orgB, {}, { page: 1, limit: 10, sort: { rank: 1 } });
    const second = await repo.page(orgB, {}, { page: 2, limit: 10, sort: { rank: 1 } });
    const third = await repo.page(orgB, {}, { page: 3, limit: 10, sort: { rank: 1 } });
    expect(first.total).toBe(25);
    expect(first.totalPages).toBe(3);
    expect(third.data).toHaveLength(5);
    const ids = [...first.data, ...second.data, ...third.data].map((w) => w.id);
    expect(new Set(ids).size).toBe(25);
    expect(first.data[0]!.rank).toBeLessThanOrEqual(first.data[9]!.rank);
    expect(first.data.every((w) => w.organizationId === 'org-b')).toBe(true);
  });

  it('updateVersioned applies once per version and refuses a stale write', async () => {
    const row = await repo.insert(orgA, { name: 'v', rank: 1 });
    const results = await Promise.all([
      repo.updateVersioned(orgA, row.id, 0, { name: 'first' }),
      repo.updateVersioned(orgA, row.id, 0, { name: 'second' }),
    ]);
    expect(results.filter((r) => r !== null)).toHaveLength(1);
    const current = await repo.findById(orgA, row.id);
    expect(current!.version).toBe(1);
  });

  it('updateVersioned cannot touch another organization’s row', async () => {
    const row = await repo.insert(orgA, { name: 'x', rank: 1 });
    expect(await repo.updateVersioned(orgB, row.id, 0, { name: 'hijack' })).toBeNull();
  });
});
