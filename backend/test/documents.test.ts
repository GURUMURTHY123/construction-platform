import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addEngineer,
  bearer,
  createContractorWithWork,
  createOrgWithUsers,
  createProjectWithEngineers,
  createTask,
} from './support/factories';
import { LocalDiskStorage } from '../src/storage/local-disk-storage';
import { startTestEnv } from './support/test-env';
import type { OrgFixture } from './support/factories';
import type { TestEnv } from './support/test-env';

// Tiny files with the right first bytes for each type.
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n');
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('fake-image-data'),
]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('fake-jpeg')]);
const WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x10, 0, 0, 0]),
  Buffer.from('WEBPVP8 '),
]);
const DOCX = Buffer.concat([
  Buffer.from([0x50, 0x4b, 0x03, 0x04]),
  Buffer.from('word/document.xml'),
]);
const TEXT = Buffer.from('Site notes: pour the slab on Monday.\n');

let env: TestEnv;
let org: OrgFixture;
let other: OrgFixture;
let p1: { id: string }; // the engineer is on this project
let p2: { id: string }; // the engineer is not
let engineer2: { user: { id: string }; token: string };

const files = () => {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else out.push(full);
    }
  };
  walk(env.uploadDir);
  return out;
};
const rows = (filter: object = {}) =>
  env.container.repositories.documents.count({ organizationId: org.organization.id }, filter);

interface UploadOptions {
  projectId?: string;
  category?: string;
  visibility?: string;
  taskId?: string;
  filename?: string;
  contentType?: string;
}
function upload(token: string, buffer: Buffer, opts: UploadOptions = {}) {
  const req = env
    .http()
    .post('/api/v1/documents')
    .set(bearer(token))
    .field('projectId', opts.projectId ?? p1.id)
    .field('category', opts.category ?? 'OTHER');
  if (opts.visibility) req.field('visibility', opts.visibility);
  if (opts.taskId) req.field('taskId', opts.taskId);
  return req.attach('file', buffer, {
    filename: opts.filename ?? 'plan.pdf',
    contentType: opts.contentType ?? 'application/pdf',
  });
}
const get = (token: string, path: string) => env.http().get(`/api/v1${path}`).set(bearer(token));
const del = (token: string, id: string) =>
  env.http().delete(`/api/v1/documents/${id}`).set(bearer(token));

beforeAll(async () => {
  env = await startTestEnv();
  org = await createOrgWithUsers(env, 'doc-a');
  other = await createOrgWithUsers(env, 'doc-b');
  engineer2 = await addEngineer(env, org, 'engineer2');
  p1 = await createProjectWithEngineers(env, org, [org.users.siteEngineer.id, engineer2.user.id]);
  p2 = await createProjectWithEngineers(env, org, []);
});
afterAll(async () => {
  await env.close();
});

describe('accepting files', () => {
  it('stores a valid pdf, hides the storage key and serves back the same bytes', async () => {
    const res = await upload(org.tokens.projectManager, PDF, { category: 'BLUEPRINT' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      projectId: p1.id,
      category: 'BLUEPRINT',
      visibility: 'INTERNAL',
      name: 'plan.pdf',
      mimeType: 'application/pdf',
      size: PDF.length,
      taskId: null,
    });
    expect(JSON.stringify(res.body)).not.toContain('storageKey');

    const download = await get(org.tokens.projectManager, `/documents/${res.body.id}/download`);
    expect(download.status).toBe(200);
    expect(Buffer.from(download.body as Buffer).equals(PDF)).toBe(true);
    expect(download.headers['content-type']).toContain('application/pdf');
    expect(download.headers['x-content-type-options']).toBe('nosniff');
    expect(download.headers['content-disposition']).toMatch(/^attachment; filename="plan.pdf"/);
    expect(download.headers['cache-control']).toContain('no-store');
  });

  it.each([
    ['png', PNG, 'site.png', 'image/png', 'PHOTO'],
    ['jpg', JPG, 'site.jpg', 'image/jpeg', 'PHOTO'],
    ['jpeg spelled out', JPG, 'site.jpeg', 'image/jpeg', 'PHOTO'],
    ['webp', WEBP, 'site.webp', 'image/webp', 'PHOTO'],
    ['text', TEXT, 'notes.txt', 'text/plain', 'OTHER'],
    [
      'docx',
      DOCX,
      'spec.docx',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'OTHER',
    ],
  ])('accepts a real %s', async (_label, buffer, filename, contentType, category) => {
    const res = await upload(org.tokens.projectManager, buffer, {
      filename,
      contentType,
      category,
    });
    expect(res.status).toBe(201);
  });

  it('accepts a file of exactly the maximum size and refuses one byte more', async () => {
    const max = 10 * 1024 * 1024;
    const fits = Buffer.concat([PDF, Buffer.alloc(max - PDF.length)]);
    expect((await upload(org.tokens.projectManager, fits)).status).toBe(201);
    const tooBig = Buffer.concat([PDF, Buffer.alloc(max + 1 - PDF.length)]);
    const res = await upload(org.tokens.projectManager, tooBig);
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('FILE_TOO_LARGE');
  });

  it('keeps accented and non-latin file names intact', async () => {
    const res = await upload(org.tokens.projectManager, PDF, { filename: 'Plan été 設計.pdf' });
    expect(res.body.name).toBe('Plan été 設計.pdf');
    const download = await get(org.tokens.projectManager, `/documents/${res.body.id}/download`);
    expect(download.headers['content-disposition']).toContain(
      `filename*=UTF-8''${encodeURIComponent('Plan été 設計.pdf')}`,
    );
  });
});

describe('refusing bad files', () => {
  it('rejects a text file renamed to .png and stores nothing', async () => {
    const before = { rows: await rows(), files: files().length };
    const res = await upload(org.tokens.projectManager, TEXT, {
      filename: 'fake.png',
      contentType: 'image/png',
      category: 'PHOTO',
    });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('FILE_CONTENT_MISMATCH');
    expect({ rows: await rows(), files: files().length }).toEqual(before);
  });

  it('rejects a png sent under a .pdf name, and a type the browser mislabelled', async () => {
    const asPdf = await upload(org.tokens.projectManager, PNG, { filename: 'a.pdf' });
    expect(asPdf.body.error.code).toBe('FILE_CONTENT_MISMATCH');
    const mislabelled = await upload(org.tokens.projectManager, PNG, {
      filename: 'a.png',
      contentType: 'text/html',
      category: 'PHOTO',
    });
    expect(mislabelled.body.error.code).toBe('FILE_CONTENT_MISMATCH');
  });

  it('rejects binary data pretending to be text and a zip pretending to be a document', async () => {
    const binary = await upload(org.tokens.projectManager, Buffer.from([1, 2, 0, 3, 4]), {
      filename: 'a.txt',
      contentType: 'text/plain',
    });
    expect(binary.body.error.code).toBe('FILE_CONTENT_MISMATCH');
    const zip = await upload(
      org.tokens.projectManager,
      Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('other/x.xml')]),
      { filename: 'a.docx', contentType: 'application/octet-stream' },
    );
    expect(zip.body.error.code).toBe('FILE_CONTENT_MISMATCH');
  });

  it.each([
    ['an executable', 'tool.exe', 'OTHER'],
    ['a script', 'run.sh', 'OTHER'],
    ['a file with no extension', 'README', 'OTHER'],
    ['an image as an invoice', 'scan.png', 'INVOICE'],
    ['a document as a photo', 'a.pdf', 'PHOTO'],
    ['text as a blueprint', 'a.txt', 'BLUEPRINT'],
  ])('rejects %s by extension', async (_label, filename, category) => {
    const res = await upload(org.tokens.projectManager, PDF, { filename, category });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('FILE_TYPE_NOT_ALLOWED');
  });

  it('rejects an empty file, a missing file and bad form fields', async () => {
    expect((await upload(org.tokens.projectManager, Buffer.alloc(0))).body.error.code).toBe(
      'FILE_EMPTY',
    );
    const missing = await env
      .http()
      .post('/api/v1/documents')
      .set(bearer(org.tokens.projectManager))
      .field('projectId', p1.id)
      .field('category', 'OTHER');
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('FILE_REQUIRED');
    expect((await upload(org.tokens.projectManager, PDF, { category: 'SECRET' })).status).toBe(400);
    expect((await upload(org.tokens.projectManager, PDF, { projectId: 'nope' })).status).toBe(400);
  });

  it('never lets a hostile file name choose where the bytes go', async () => {
    const res = await upload(org.tokens.projectManager, PDF, { filename: '../../../etc/x.pdf' });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe('x.pdf');
    const stored = await env.container.repositories.documents.getOrThrow(
      { organizationId: org.organization.id },
      res.body.id,
      'Document',
    );
    expect(stored.storageKey).toMatch(
      new RegExp(`^${org.organization.id}/${p1.id}/[0-9a-f-]{36}\\.pdf$`),
    );
    expect(existsSync(join(env.uploadDir, stored.storageKey))).toBe(true);
  });
});

describe('who can reach which project', () => {
  it('answers 404 for a project the engineer is not on, and for another organization', async () => {
    expect((await upload(org.tokens.siteEngineer, PDF, { projectId: p2.id })).status).toBe(404);
    expect((await upload(other.tokens.projectManager, PDF, { projectId: p1.id })).status).toBe(404);
    expect((await get(org.tokens.siteEngineer, `/documents?projectId=${p2.id}`)).status).toBe(404);
  });

  it('keeps one organization’s documents invisible to another', async () => {
    const doc = await upload(org.tokens.projectManager, PDF);
    for (const path of [`/documents/${doc.body.id}`, `/documents/${doc.body.id}/download`]) {
      expect((await get(other.tokens.orgAdmin, path)).status).toBe(404);
    }
    expect((await del(other.tokens.orgAdmin, doc.body.id)).status).toBe(404);
    expect((await get(other.tokens.orgAdmin, '/documents')).body.total).toBe(0);
  });

  it('does not list documents of projects the engineer is not on', async () => {
    const hidden = await upload(org.tokens.projectManager, PDF, {
      projectId: p2.id,
      filename: 'hidden-plan.pdf',
    });
    const list = await get(org.tokens.siteEngineer, '/documents?limit=100');
    expect(list.status).toBe(200);
    expect(list.body.data.map((d: { id: string }) => d.id)).not.toContain(hidden.body.id);
    expect((await get(org.tokens.siteEngineer, `/documents/${hidden.body.id}`)).status).toBe(404);
  });
});

describe('deleting', () => {
  it('lets the uploader delete their own file, removing the record and the bytes', async () => {
    const doc = await upload(org.tokens.siteEngineer, PDF, { filename: 'mine.pdf' });
    const key = (
      await env.container.repositories.documents.getOrThrow(
        { organizationId: org.organization.id },
        doc.body.id,
        'Document',
      )
    ).storageKey;
    expect(existsSync(join(env.uploadDir, key))).toBe(true);
    expect((await del(org.tokens.siteEngineer, doc.body.id)).status).toBe(204);
    expect(existsSync(join(env.uploadDir, key))).toBe(false);
    expect((await get(org.tokens.projectManager, `/documents/${doc.body.id}`)).status).toBe(404);
    expect((await del(org.tokens.siteEngineer, doc.body.id)).status).toBe(404);
  });

  it('stops an engineer deleting a colleague’s file but lets a manager do it', async () => {
    const doc = await upload(org.tokens.projectManager, PDF, { filename: 'managers.pdf' });
    const byEngineer = await del(org.tokens.siteEngineer, doc.body.id);
    expect(byEngineer.status).toBe(403);
    expect((await get(org.tokens.projectManager, `/documents/${doc.body.id}`)).status).toBe(200);

    const theirs = await upload(engineer2.token, PDF, { filename: 'engineer2.pdf' });
    expect((await del(org.tokens.siteEngineer, theirs.body.id)).status).toBe(403);
    expect((await del(org.tokens.projectManager, theirs.body.id)).status).toBe(204);
  });
});

describe('contractors', () => {
  it('see only contractor-visible documents of their assigned project and can upload photos', async () => {
    const work = await createContractorWithWork(env, org);
    const shared = await upload(org.tokens.projectManager, PDF, {
      projectId: work.projectId,
      visibility: 'CONTRACTOR',
      filename: 'shared.pdf',
    });
    const internal = await upload(org.tokens.projectManager, PDF, {
      projectId: work.projectId,
      visibility: 'INTERNAL',
      filename: 'internal.pdf',
    });
    const elsewhere = await upload(org.tokens.projectManager, PDF, {
      projectId: p1.id,
      visibility: 'CONTRACTOR',
      filename: 'other-project.pdf',
    });

    const list = await get(work.token, '/documents?limit=100');
    expect(list.status).toBe(200);
    const ids = list.body.data.map((d: { id: string }) => d.id);
    expect(ids).toContain(shared.body.id);
    expect(ids).not.toContain(internal.body.id);
    expect(ids).not.toContain(elsewhere.body.id);

    expect((await get(work.token, `/documents/${shared.body.id}/download`)).status).toBe(200);
    expect((await get(work.token, `/documents/${internal.body.id}`)).status).toBe(404);
    expect((await get(work.token, `/documents/${internal.body.id}/download`)).status).toBe(404);
    expect((await get(work.token, `/documents/${elsewhere.body.id}`)).status).toBe(404);

    const photo = await upload(work.token, PNG, {
      projectId: work.projectId,
      category: 'PHOTO',
      visibility: 'INTERNAL', // ignored: a contractor's upload is always contractor-visible
      filename: 'progress.png',
      contentType: 'image/png',
    });
    expect(photo.status).toBe(201);
    expect(photo.body.visibility).toBe('CONTRACTOR');
    expect((await del(work.token, photo.body.id)).status).toBe(204);
  });

  it('cannot upload other categories, to unassigned projects, or delete others’ files', async () => {
    const work = await createContractorWithWork(env, org);
    expect(
      (await upload(work.token, PDF, { projectId: work.projectId, category: 'BLUEPRINT' })).status,
    ).toBe(403);
    expect(
      (
        await upload(work.token, PNG, {
          projectId: p2.id,
          category: 'PHOTO',
          filename: 'a.png',
          contentType: 'image/png',
        })
      ).status,
    ).toBe(404);
    const shared = await upload(org.tokens.projectManager, PDF, {
      projectId: work.projectId,
      visibility: 'CONTRACTOR',
    });
    expect((await del(work.token, shared.body.id)).status).toBe(403);
  });
});

describe('task attachments', () => {
  it('attaches to a task of the same project and lists by task', async () => {
    const task = await createTask(env, org.tokens.projectManager, p1.id);
    const doc = await upload(org.tokens.siteEngineer, PNG, {
      taskId: task.id,
      category: 'PHOTO',
      filename: 'crack.png',
      contentType: 'image/png',
    });
    expect(doc.status).toBe(201);
    expect(doc.body.taskId).toBe(task.id);
    const list = await get(org.tokens.projectManager, `/documents?taskId=${task.id}`);
    expect(list.body.data.map((d: { id: string }) => d.id)).toEqual([doc.body.id]);
  });

  it('refuses a task from another project', async () => {
    const task = await createTask(env, org.tokens.projectManager, p2.id);
    const res = await upload(org.tokens.projectManager, PDF, { taskId: task.id });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('TASK_NOT_IN_PROJECT');
  });

  it('removes the attachments (records and files) when the task is deleted', async () => {
    const task = await createTask(env, org.tokens.projectManager, p1.id);
    const doc = await upload(org.tokens.projectManager, PDF, { taskId: task.id });
    const key = (
      await env.container.repositories.documents.getOrThrow(
        { organizationId: org.organization.id },
        doc.body.id,
        'Document',
      )
    ).storageKey;
    expect(
      (await env.http().delete(`/api/v1/tasks/${task.id}`).set(bearer(org.tokens.projectManager)))
        .status,
    ).toBe(204);
    expect(await rows({ taskId: task.id })).toBe(0);
    expect(existsSync(join(env.uploadDir, key))).toBe(false);
  });

  it('stops a contractor attaching to a task that is not theirs', async () => {
    const work = await createContractorWithWork(env, org);
    const task = await createTask(env, org.tokens.projectManager, work.projectId);
    const res = await upload(work.token, PNG, {
      projectId: work.projectId,
      taskId: task.id,
      category: 'PHOTO',
      filename: 'a.png',
      contentType: 'image/png',
    });
    expect(res.status).toBe(404);
  });
});

describe('listing', () => {
  it('filters by category and name, sorts, and paginates', async () => {
    const fresh = await createProjectWithEngineers(env, org, []);
    const names = ['alpha.pdf', 'beta.pdf', 'gamma.pdf'];
    for (const filename of names) {
      await upload(org.tokens.projectManager, PDF, {
        projectId: fresh.id,
        category: 'INVOICE',
        filename,
      });
    }
    await upload(org.tokens.projectManager, PNG, {
      projectId: fresh.id,
      category: 'PHOTO',
      filename: 'site-photo.png',
      contentType: 'image/png',
    });
    const base = `/documents?projectId=${fresh.id}`;
    expect((await get(org.tokens.projectManager, base)).body.total).toBe(4);
    expect((await get(org.tokens.projectManager, `${base}&category=INVOICE`)).body.total).toBe(3);
    const search = await get(org.tokens.projectManager, `${base}&q=PHOTO`);
    expect(search.body.data.map((d: { name: string }) => d.name)).toEqual(['site-photo.png']);
    const sorted = await get(
      org.tokens.projectManager,
      `${base}&category=INVOICE&sort=name:asc&limit=2`,
    );
    expect(sorted.body.data.map((d: { name: string }) => d.name)).toEqual([
      'alpha.pdf',
      'beta.pdf',
    ]);
    expect(sorted.body.totalPages).toBe(2);
    const second = await get(
      org.tokens.projectManager,
      `${base}&category=INVOICE&sort=name:asc&limit=2&page=2`,
    );
    expect(second.body.data.map((d: { name: string }) => d.name)).toEqual(['gamma.pdf']);
    expect((await get(org.tokens.projectManager, `${base}&sort=storageKey:asc`)).status).toBe(400);
  });

  it('treats a search for regex characters as plain text', async () => {
    const res = await get(org.tokens.projectManager, '/documents?q=.*');
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(0);
  });

  it('requires signing in', async () => {
    expect((await env.http().get('/api/v1/documents')).status).toBe(401);
  });
});

describe('local disk storage', () => {
  it('refuses keys that would leave its folder', async () => {
    const storage = new LocalDiskStorage(join(env.uploadDir, 'sandbox'));
    await expect(storage.put('../escape.txt', Buffer.from('x'))).rejects.toThrow(
      'Invalid storage key',
    );
    await expect(storage.put('/etc/escape.txt', Buffer.from('x'))).rejects.toThrow(
      'Invalid storage key',
    );
    expect(await storage.exists('../escape.txt')).toBe(false);
  });

  it('removing a file that is already gone is not an error', async () => {
    const storage = new LocalDiskStorage(join(env.uploadDir, 'sandbox'));
    await storage.put('a/b.txt', Buffer.from('x'));
    await storage.remove('a/b.txt');
    await expect(storage.remove('a/b.txt')).resolves.toBeUndefined();
  });
});
