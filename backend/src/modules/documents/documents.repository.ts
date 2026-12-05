import { TenantRepository } from '../../common/tenant-repository';
import { DocumentModel } from './documents.schema';
import type { DocumentDoc } from './documents.schema';

export type StoredDocument = DocumentDoc & { id: string };

export class DocumentRepository extends TenantRepository<DocumentDoc> {
  constructor() {
    super(DocumentModel);
  }
}
