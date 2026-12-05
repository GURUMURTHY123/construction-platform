import { createServer } from 'node:http';
import type { Server as HttpServer } from 'node:http';
import { io as connectClient } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  FakeAssignments,
  bearer,
  createContractorLogin,
  createOrgWithUsers,
  createTask,
  createTeamProject,
  newId,
} from './support/factories';
import { AccessTokenService } from '../src/infrastructure/auth/access-token-service';
import { startTestEnv } from './support/test-env';
import type { OrgFixture } from './support/factories';
import type { TestEnv } from './support/test-env';

let env: TestEnv;
let server: HttpServer;
let url: string;
let orgA: OrgFixture;
let orgB: OrgFixture;
let project: { id: string; version: number };
const assignments = new FakeAssignments();
const open: Socket[] = [];

beforeAll(async () => {
  env = await startTestEnv({ assignments });
  server = createServer(env.app);
  env.container.infrastructure.gateway.attach(server);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  url = `http://localhost:${(server.address() as { port: number }).port}`;
  orgA = await createOrgWithUsers(env, 'rt-a');
  orgB = await createOrgWithUsers(env, 'rt-b');
  project = await createTeamProject(env, orgA);
});
afterEach(() => {
  for (const socket of open.splice(0)) socket.close();
});
afterAll(async () => {
  await env.container.infrastructure.gateway.close();
  await env.close();
});

/** Connects and resolves once connected; rejects with the server's error message otherwise. */
function connect(token: string | undefined): Promise<Socket> {
  const socket = connectClient(url, {
    auth: token === undefined ? {} : { token },
    transports: ['websocket'],
    reconnection: false,
  });
  open.push(socket);
  return new Promise((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', (error) => reject(error));
  });
}

const join = (socket: Socket, projectId: string): Promise<{ ok: boolean; code?: string }> =>
  new Promise((resolve) => socket.emit('project.join', { projectId }, resolve));

const nextEvent = <T = any>(socket: Socket, event: string, ms = 2000): Promise<T> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no "${event}" within ${ms}ms`)), ms);
    socket.once(event, (data: T) => {
      clearTimeout(timer);
      resolve(data);
    });
  });

/** Resolves true when nothing arrives in the window (so a leak would fail the test). */
const staysSilent = (socket: Socket, event: string, ms = 400): Promise<boolean> =>
  new Promise((resolve) => {
    const onEvent = () => resolve(false);
    socket.once(event, onEvent);
    setTimeout(() => {
      socket.off(event, onEvent);
      resolve(true);
    }, ms);
  });

describe('connecting', () => {
  it('rejects a connection without a token, with a bad token, and for a platform user', async () => {
    await expect(connect(undefined)).rejects.toThrow('UNAUTHORIZED');
    await expect(connect('garbage')).rejects.toThrow('UNAUTHORIZED');
    const { createSuperAdmin } = await import('./support/factories');
    await expect(connect((await createSuperAdmin(env)).token)).rejects.toThrow('UNAUTHORIZED');
  });

  it('accepts a valid token', async () => {
    const socket = await connect(orgA.tokens.projectManager);
    expect(socket.connected).toBe(true);
  });

  it('disconnects when the access token expires, so a stale session cannot linger', async () => {
    // Same secret, but a token that lives only two seconds.
    const shortLived = new AccessTokenService(env.env.JWT_ACCESS_SECRET, '2s');
    const caller = env.container.infrastructure.accessTokens.verify(orgA.tokens.projectManager);
    const socket = await connect(shortLived.sign(caller));
    const reason = await nextEvent<string>(socket, 'disconnect', 5000);
    expect(reason).toBe('io server disconnect');
  });
});

describe('joining project rooms', () => {
  it('lets a team member join and refuses everyone else with the same answer', async () => {
    const manager = await connect(orgA.tokens.projectManager);
    expect(await join(manager, project.id)).toEqual({ ok: true });

    const outsiderB = await connect(orgB.tokens.projectManager); // another organization
    expect(await join(outsiderB, project.id)).toEqual({ ok: false, code: 'NOT_FOUND' });

    const notOnTeam = await createTeamProject(env, orgA);
    await env
      .http()
      .put(`/api/v1/projects/${notOnTeam.id}/team`)
      .set(bearer(orgA.tokens.projectManager))
      .send({
        version: notOnTeam.version,
        team: [{ userId: orgA.users.projectManager.id, projectRole: 'MANAGER' }],
      });
    const engineer = await connect(orgA.tokens.siteEngineer);
    expect(await join(engineer, notOnTeam.id)).toEqual({ ok: false, code: 'NOT_FOUND' });

    expect(await join(engineer, 'not-an-id')).toEqual({ ok: false, code: 'NOT_FOUND' });
    expect(await join(engineer, newId())).toEqual({ ok: false, code: 'NOT_FOUND' });
    const contractor = await connect(orgA.tokens.contractor);
    expect(await join(contractor, project.id)).toEqual({ ok: false, code: 'NOT_FOUND' });
  });
});

describe('receiving events', () => {
  it('delivers a task update to team members who joined, with the client mutation id', async () => {
    const manager = await connect(orgA.tokens.projectManager);
    const engineer = await connect(orgA.tokens.siteEngineer);
    await join(manager, project.id);
    await join(engineer, project.id);
    const task = await createTask(env, orgA.tokens.projectManager, project.id, {
      title: 'Live task',
    });

    const incoming = nextEvent(engineer, 'task.updated');
    await env
      .http()
      .patch(`/api/v1/tasks/${task.id}`)
      .set(bearer(orgA.tokens.projectManager))
      .set('x-client-mutation-id', 'mut-9')
      .send({ version: 0, title: 'Live task renamed' });
    const event = await incoming;
    expect(event).toMatchObject({
      type: 'task.updated',
      projectId: project.id,
      organizationId: orgA.organization.id,
    });
    expect(event.payload.task).toMatchObject({ title: 'Live task renamed', version: 1 });
    expect(event.payload.clientMutationId).toBe('mut-9');
    expect(event.actorId).toBe(orgA.users.projectManager.id);
  });

  it('delivers moves and comments too', async () => {
    const engineer = await connect(orgA.tokens.siteEngineer);
    await join(engineer, project.id);
    const task = await createTask(env, orgA.tokens.projectManager, project.id, {
      title: 'Movable',
    });

    const moved = nextEvent(engineer, 'task.moved');
    await env
      .http()
      .post(`/api/v1/tasks/${task.id}/move`)
      .set(bearer(orgA.tokens.projectManager))
      .send({ version: 0, status: 'IN_PROGRESS' });
    expect((await moved).payload).toMatchObject({ from: 'TODO', to: 'IN_PROGRESS' });

    const commented = nextEvent(engineer, 'comment.created');
    await env
      .http()
      .post(`/api/v1/tasks/${task.id}/comments`)
      .set(bearer(orgA.tokens.projectManager))
      .send({ body: 'Look at this' });
    expect((await commented).payload.comment.body).toBe('Look at this');
  });

  it('does not deliver to a member who has not joined the room', async () => {
    const lurker = await connect(orgA.tokens.siteEngineer); // connected, never joined
    const task = await createTask(env, orgA.tokens.projectManager, project.id, {
      title: 'Quiet task',
    });
    const silent = staysSilent(lurker, 'task.updated');
    await env
      .http()
      .patch(`/api/v1/tasks/${task.id}`)
      .set(bearer(orgA.tokens.projectManager))
      .send({ version: 0, title: 'Quiet renamed' });
    expect(await silent).toBe(true);
  });

  it('never delivers to another organization, even one that tries to join', async () => {
    const spy = await connect(orgB.tokens.orgAdmin);
    await join(spy, project.id); // refused
    const task = await createTask(env, orgA.tokens.projectManager, project.id, {
      title: 'Private task',
    });
    const silent = Promise.all([staysSilent(spy, 'task.updated'), staysSilent(spy, 'task.moved')]);
    await env
      .http()
      .patch(`/api/v1/tasks/${task.id}`)
      .set(bearer(orgA.tokens.projectManager))
      .send({ version: 0, title: 'Private renamed' });
    await env
      .http()
      .post(`/api/v1/tasks/${task.id}/move`)
      .set(bearer(orgA.tokens.projectManager))
      .send({ version: 1, status: 'REVIEW' });
    expect(await silent).toEqual([true, true]);
  });

  it('sends a contractor only the events for their own tasks', async () => {
    const contractorId = newId();
    assignments.assign(contractorId, project.id);
    const { token } = await createContractorLogin(env, orgA.organization.id, contractorId);
    const contractor = await connect(token);

    const mineIncoming = nextEvent(contractor, 'task.created');
    await createTask(env, orgA.tokens.projectManager, project.id, {
      title: 'For the contractor',
      contractorId,
    });
    expect((await mineIncoming).payload.task.title).toBe('For the contractor');

    const silent = staysSilent(contractor, 'task.created');
    await createTask(env, orgA.tokens.projectManager, project.id, { title: 'For someone else' });
    expect(await silent).toBe(true);
  });

  it('keeps working after a reconnect once the client re-joins its rooms', async () => {
    const first = await connect(orgA.tokens.siteEngineer);
    await join(first, project.id);
    first.disconnect();
    const second = await connect(orgA.tokens.siteEngineer); // a new connection has no rooms yet
    const task = await createTask(env, orgA.tokens.projectManager, project.id, {
      title: 'After reconnect',
    });

    const before = staysSilent(second, 'task.updated');
    await env
      .http()
      .patch(`/api/v1/tasks/${task.id}`)
      .set(bearer(orgA.tokens.projectManager))
      .send({ version: 0, title: 'Before rejoin' });
    expect(await before).toBe(true);

    expect(await join(second, project.id)).toEqual({ ok: true });
    const after = nextEvent(second, 'task.updated');
    await env
      .http()
      .patch(`/api/v1/tasks/${task.id}`)
      .set(bearer(orgA.tokens.projectManager))
      .send({ version: 1, title: 'After rejoin' });
    expect((await after).payload.task.title).toBe('After rejoin');
  });

  it('stops delivering after the client leaves a project room', async () => {
    const engineer = await connect(orgA.tokens.siteEngineer);
    await join(engineer, project.id);
    await new Promise((resolve) =>
      engineer.emit('project.leave', { projectId: project.id }, resolve),
    );
    const task = await createTask(env, orgA.tokens.projectManager, project.id, {
      title: 'Left room',
    });
    const silent = staysSilent(engineer, 'task.updated');
    await env
      .http()
      .patch(`/api/v1/tasks/${task.id}`)
      .set(bearer(orgA.tokens.projectManager))
      .send({ version: 0, title: 'Left room renamed' });
    expect(await silent).toBe(true);
  });
});
