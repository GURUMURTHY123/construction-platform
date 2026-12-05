import type { TenantScope } from '../../common/tenancy';
import type { ContractorAssignmentLookup } from '../projects/project-access';
import type { AssignmentRepository } from './contractors.repository';

/**
 * Answers the project module's question "which projects is this contractor on?". A contractor keeps access
 * to a finished assignment (to see invoices and history) but loses it when the assignment is cancelled.
 */
export class AssignmentLookup implements ContractorAssignmentLookup {
  constructor(private readonly assignments: AssignmentRepository) {}

  async projectIdsForContractor(scope: TenantScope, contractorId: string): Promise<string[]> {
    const rows = await this.assignments.findMany(scope, {
      contractorId,
      status: { $in: ['ACTIVE', 'COMPLETED'] },
    });
    return [...new Set(rows.map((row) => row.projectId))];
  }

  /** Work can only be handed to a contractor on an active assignment. */
  async isAssigned(scope: TenantScope, contractorId: string, projectId: string): Promise<boolean> {
    return (await this.assignments.count(scope, { contractorId, projectId, status: 'ACTIVE' })) > 0;
  }
}
