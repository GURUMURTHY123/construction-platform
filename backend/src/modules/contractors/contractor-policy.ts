import type { AuthUser } from '../../common/context';
import { forbidden, notFound } from '../../common/errors';

/**
 * Contractors are outside the company. They see and act only on their own profile, assignments, progress
 * and invoices; everything else about them is a 404, never a 403, so ids cannot be probed.
 */
export class ContractorPolicy {
  isContractor(user: AuthUser): boolean {
    return user.contractorId !== null || user.roleKey === 'CONTRACTOR';
  }

  /** The contractor profile id a contractor user acts as. */
  contractorIdOf(user: AuthUser): string {
    if (!user.contractorId) throw forbidden('This account is not linked to a contractor profile');
    return user.contractorId;
  }

  assertIsContractor(user: AuthUser): string {
    if (!this.isContractor(user)) throw forbidden('Only contractors can do this');
    return this.contractorIdOf(user);
  }

  assertNotContractor(user: AuthUser): void {
    if (this.isContractor(user)) throw forbidden('Contractors cannot do this');
  }

  /** For a contractor, anything that is not theirs does not exist. Staff pass through. */
  assertVisible(user: AuthUser, ownerContractorId: string): void {
    if (this.isContractor(user) && user.contractorId !== ownerContractorId)
      throw notFound('Resource');
  }

  /** Extra list condition: a contractor's lists are limited to their own rows. */
  visibilityFilter(user: AuthUser): Record<string, unknown> {
    return this.isContractor(user) ? { contractorId: user.contractorId ?? '__none__' } : {};
  }
}
