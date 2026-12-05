import type { MaterialRequestStatus } from '@site/shared';
import { isValidId } from '../../common/ids';
import type { TenantScope } from '../../common/tenancy';
import { TenantRepository } from '../../common/tenant-repository';
import { MaterialRequestModel } from './material-requests.schema';
import type { MaterialRequestDoc } from './material-requests.schema';

export type MaterialRequest = MaterialRequestDoc & { id: string };

export class MaterialRequestRepository extends TenantRepository<MaterialRequestDoc> {
  constructor() {
    super(MaterialRequestModel);
  }

  /**
   * Moves a request to a new status, but only if it is currently in one of the `from` statuses. One atomic
   * operation, so of two simultaneous attempts exactly one succeeds. Returns null for the loser.
   */
  async transition(
    scope: TenantScope,
    id: string,
    from: MaterialRequestStatus[],
    patch: Partial<Pick<MaterialRequestDoc, 'status' | 'decidedAt' | 'issuedAt'>>,
  ): Promise<MaterialRequest | null> {
    if (!isValidId(id)) return null;
    const updated = await this.model
      .findOneAndUpdate(
        this.scoped(scope, { _id: id, status: { $in: from } }),
        { $set: patch, $inc: { version: 1 } },
        { new: true },
      )
      .lean();
    return this.toPlain(updated);
  }

  async attachApproval(
    scope: TenantScope,
    id: string,
    approvalId: string,
  ): Promise<MaterialRequest | null> {
    return this.updatePlain(scope, id, { approvalId });
  }
}
