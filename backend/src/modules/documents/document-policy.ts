import { levelAtLeast } from '@site/shared';
import type { DocumentCategory, DocumentVisibility } from '@site/shared';
import type { AuthUser } from '../../common/context';
import { forbidden, notFound } from '../../common/errors';
import type { StoredDocument } from './documents.repository';

/**
 * Who may do what with documents, in one place:
 *  - staff see every document of the projects they can access;
 *  - a contractor sees only CONTRACTOR-visibility documents of the projects they are assigned to, and may
 *    only upload PHOTOs (always visible to contractors);
 *  - deleting your own upload is allowed; deleting someone else's needs full documents access.
 */
export class DocumentPolicy {
  isContractor(user: AuthUser): boolean {
    return user.contractorId !== null || user.roleKey === 'CONTRACTOR';
  }

  /** A condition to add to every list query. */
  visibilityFilter(user: AuthUser): object {
    return this.isContractor(user) ? { visibility: 'CONTRACTOR' } : {};
  }

  /** A hidden document looks exactly like a missing one. */
  assertVisible(user: AuthUser, document: StoredDocument): void {
    if (this.isContractor(user) && document.visibility !== 'CONTRACTOR') throw notFound('Document');
  }

  assertCanUpload(user: AuthUser, category: DocumentCategory): void {
    if (this.isContractor(user) && category !== 'PHOTO') {
      throw forbidden('Contractors can only upload photos');
    }
  }

  /** Contractors cannot choose: whatever they upload is visible to contractors. */
  visibilityFor(user: AuthUser, requested: DocumentVisibility): DocumentVisibility {
    return this.isContractor(user) ? 'CONTRACTOR' : requested;
  }

  assertCanDelete(user: AuthUser, document: StoredDocument): void {
    if (document.uploadedBy === user.id) return;
    if (levelAtLeast(user.permissions.documents, 'FULL')) return;
    throw forbidden('Only the person who uploaded this file, or a manager, can delete it');
  }
}
