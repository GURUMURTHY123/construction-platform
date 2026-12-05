import { randomUUID } from 'node:crypto';
import type { ListDocumentsQuery, UploadDocumentInput } from '@site/shared';
import type { AuthUser } from '../../common/context';
import { AppError, conflict, notFound, unprocessable } from '../../common/errors';
import type { EventBus } from '../../common/events';
import type { Page, PageRequest } from '../../common/pagination';
import type { StoragePort } from '../../common/ports';
import { escapeRegex } from '../../common/search';
import { scopeOf } from '../../common/tenancy';
import type { ProjectAccess } from '../projects/project-access';
import type { TaskRepository } from '../tasks/tasks.repository';
import type { DocumentPolicy } from './document-policy';
import type { DocumentRepository, StoredDocument } from './documents.repository';
import type { FileValidator, IncomingFile } from './file-validator';

export interface DownloadableFile {
  stream: NodeJS.ReadableStream;
  filename: string;
  mimeType: string;
  size: number;
}

/** Uploads, lists, downloads and deletes project documents (files are kept behind the StoragePort). */
export class DocumentService {
  constructor(
    private readonly documents: DocumentRepository,
    private readonly tasks: TaskRepository,
    private readonly storage: StoragePort,
    private readonly validator: FileValidator,
    private readonly policy: DocumentPolicy,
    private readonly access: ProjectAccess,
    private readonly bus: EventBus,
  ) {}

  async list(
    user: AuthUser,
    query: ListDocumentsQuery,
    page: PageRequest,
  ): Promise<Page<StoredDocument>> {
    const conditions: object[] = [this.policy.visibilityFilter(user)];
    if (query.projectId) {
      await this.access.assertCanAccess(user, query.projectId);
      conditions.push({ projectId: query.projectId });
    } else {
      const ids = await this.access.accessibleProjectIds(user);
      if (ids !== 'ALL') conditions.push({ projectId: { $in: ids } });
    }
    if (query.taskId) conditions.push({ taskId: query.taskId });
    if (query.category) conditions.push({ category: query.category });
    if (query.visibility) conditions.push({ visibility: query.visibility });
    if (query.q) conditions.push({ name: { $regex: escapeRegex(query.q), $options: 'i' } });
    const filter = { $and: conditions.filter((c) => Object.keys(c).length > 0) };
    return this.documents.page(scopeOf(user), filter, page);
  }

  async get(user: AuthUser, id: string): Promise<StoredDocument> {
    const document = await this.documents.getOrThrow(scopeOf(user), id, 'Document');
    this.policy.assertVisible(user, document);
    await this.access.assertCanAccess(user, document.projectId);
    return document;
  }

  async upload(
    user: AuthUser,
    input: UploadDocumentInput,
    file: IncomingFile,
  ): Promise<StoredDocument> {
    const scope = scopeOf(user);
    this.policy.assertCanUpload(user, input.category);
    await this.access.assertCanAccess(user, input.projectId);
    if (input.taskId) await this.assertTaskBelongs(user, input.taskId, input.projectId);

    const checked = this.validator.validate(file, input.category);

    // Write the bytes first; if recording them fails, take them out again so nothing is left behind.
    const storageKey = `${scope.organizationId}/${input.projectId}/${randomUUID()}.${checked.extension}`;
    await this.storage.put(storageKey, file.buffer);
    let stored: StoredDocument;
    try {
      stored = await this.documents.insert(scope, {
        projectId: input.projectId,
        taskId: input.taskId ?? null,
        category: input.category,
        visibility: this.policy.visibilityFor(user, input.visibility),
        name: checked.displayName,
        mimeType: checked.mimeType,
        size: file.size,
        storageKey,
        uploadedBy: user.id,
        uploadedByName: user.name,
      });
    } catch (error) {
      await this.storage.remove(storageKey).catch(() => undefined);
      throw error;
    }

    await this.bus.publish({
      type: 'document.uploaded',
      organizationId: scope.organizationId,
      actorId: user.id,
      projectId: stored.projectId,
      payload: {
        id: stored.id,
        name: stored.name,
        category: stored.category,
        taskId: stored.taskId,
        visibility: stored.visibility,
      },
    });
    return stored;
  }

  async download(user: AuthUser, id: string): Promise<DownloadableFile> {
    const document = await this.get(user, id);
    if (!(await this.storage.exists(document.storageKey))) {
      throw new AppError(404, 'FILE_MISSING', 'The stored file could not be found');
    }
    return {
      stream: this.storage.read(document.storageKey),
      filename: document.name,
      mimeType: document.mimeType,
      size: document.size,
    };
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    const document = await this.get(user, id);
    this.policy.assertCanDelete(user, document);
    // Delete the record first: it is what makes the file reachable. A failure to delete the bytes
    // afterwards only leaves an unreachable file behind.
    if (!(await this.documents.deleteById(scopeOf(user), id))) {
      throw conflict('DOCUMENT_ALREADY_DELETED', 'This document was just deleted');
    }
    await this.storage.remove(document.storageKey).catch(() => undefined);
    await this.bus.publish({
      type: 'document.deleted',
      organizationId: document.organizationId,
      actorId: user.id,
      projectId: document.projectId,
      payload: { id: document.id, name: document.name, taskId: document.taskId },
    });
  }

  /** Removes every attachment of a deleted task (called from an event subscriber). */
  async removeForTask(organizationId: string, taskId: string): Promise<void> {
    const scope = { organizationId };
    const attachments = await this.documents.findMany(scope, { taskId });
    for (const document of attachments) {
      if (await this.documents.deleteById(scope, document.id)) {
        await this.storage.remove(document.storageKey).catch(() => undefined);
      }
    }
  }

  private async assertTaskBelongs(user: AuthUser, taskId: string, projectId: string) {
    const task = await this.tasks.findById(scopeOf(user), taskId);
    if (!task || task.projectId !== projectId) {
      throw unprocessable('TASK_NOT_IN_PROJECT', 'That task does not belong to this project');
    }
    // A contractor may only attach files to the tasks assigned to them.
    if (this.policy.isContractor(user) && task.contractorId !== user.contractorId) {
      throw notFound('Task');
    }
  }
}
