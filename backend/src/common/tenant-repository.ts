import type { Model } from 'mongoose';
import { conflict, notFound } from './errors';
import { isValidId } from './ids';
import { toPage } from './pagination';
import type { Page, PageRequest } from './pagination';
import type { TenantScope } from './tenancy';

type Plain<T> = T & { id: string };

/* The base class is generic over the plain shape; the concrete Mongoose model type is erased here on purpose. */
/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Base class for every repository of tenant-owned data. Each method takes a TenantScope and always adds
 * `organizationId` to the filter, so isolation does not depend on every caller remembering it.
 * Results are plain objects with `id` (string) instead of `_id`.
 */
export abstract class TenantRepository<T extends object> {
  protected constructor(protected readonly model: Model<any>) {}

  protected scoped(scope: TenantScope, filter: object = {}): Record<string, unknown> {
    return { ...filter, organizationId: scope.organizationId };
  }

  protected toPlain(doc: any): Plain<T> | null {
    if (!doc) return null;
    const { _id, __v, ...rest } = doc;
    return { id: String(_id), ...rest } as Plain<T>;
  }

  async findById(scope: TenantScope, id: string): Promise<Plain<T> | null> {
    if (!isValidId(id)) return null;
    return this.toPlain(await this.model.findOne(this.scoped(scope, { _id: id })).lean());
  }

  /** Like findById but throws a 404 naming the resource. */
  async getOrThrow(scope: TenantScope, id: string, label: string): Promise<Plain<T>> {
    const found = await this.findById(scope, id);
    if (!found) throw notFound(label);
    return found;
  }

  async findOne(scope: TenantScope, filter: object): Promise<Plain<T> | null> {
    return this.toPlain(await this.model.findOne(this.scoped(scope, filter)).lean());
  }

  async findMany(scope: TenantScope, filter: object, sort: Record<string, 1 | -1> = { _id: 1 }) {
    const rows = await this.model.find(this.scoped(scope, filter)).sort(sort).lean();
    return rows.map((row) => this.toPlain(row) as Plain<T>);
  }

  /** Runs an aggregation pipeline over this organization's rows only (the tenant match is always first). */
  async aggregate<R>(scope: TenantScope, pipeline: object[]): Promise<R[]> {
    return this.model.aggregate([
      { $match: { organizationId: scope.organizationId } },
      ...pipeline,
    ] as never[]) as unknown as Promise<R[]>;
  }

  async count(scope: TenantScope, filter: object = {}): Promise<number> {
    return this.model.countDocuments(this.scoped(scope, filter));
  }

  async page(scope: TenantScope, filter: object, req: PageRequest): Promise<Page<Plain<T>>> {
    const where = this.scoped(scope, filter);
    // `_id` is a tiebreaker so pages never overlap or skip rows when the sort field has duplicates.
    const sort = { ...req.sort, _id: 1 as const };
    const [rows, total] = await Promise.all([
      this.model
        .find(where)
        .sort(sort)
        .skip((req.page - 1) * req.limit)
        .limit(req.limit)
        .lean(),
      this.model.countDocuments(where),
    ]);
    return toPage(
      rows.map((row) => this.toPlain(row) as Plain<T>),
      total,
      req,
    );
  }

  async insert(scope: TenantScope, data: object): Promise<Plain<T>> {
    // organizationId comes last so a caller can never choose another tenant.
    const created = await this.model.create({ ...data, organizationId: scope.organizationId });
    return this.toPlain(created.toObject()) as Plain<T>;
  }

  /**
   * Optimistic update that explains a failure: 404 when the row does not exist, otherwise 409
   * VERSION_CONFLICT carrying the current state. `present` shapes that state for the caller, so a
   * conflict response never leaks fields the caller may not see.
   */
  async updateVersionedOrThrow(
    scope: TenantScope,
    id: string,
    version: number,
    patch: object,
    label: string,
    present: (current: Plain<T>) => unknown = (current) => current,
  ): Promise<Plain<T>> {
    const updated = await this.updateVersioned(scope, id, version, patch);
    if (updated) return updated;
    const current = await this.findById(scope, id);
    if (!current) throw notFound(label);
    throw conflict('VERSION_CONFLICT', `${label} was changed by someone else`, {
      current: present(current),
    });
  }

  async deleteById(scope: TenantScope, id: string): Promise<boolean> {
    if (!isValidId(id)) return false;
    const result = await this.model.deleteOne(this.scoped(scope, { _id: id }));
    return result.deletedCount === 1;
  }

  /** Unversioned partial update for low-contention admin data (roles, users, organizations). */
  async updatePlain(scope: TenantScope, id: string, patch: object): Promise<Plain<T> | null> {
    if (!isValidId(id)) return null;
    return this.toPlain(
      await this.model
        .findOneAndUpdate(this.scoped(scope, { _id: id }), { $set: patch }, { new: true })
        .lean(),
    );
  }

  /** Optimistic update: succeeds only when the stored version still equals `version`. */
  async updateVersioned(
    scope: TenantScope,
    id: string,
    version: number,
    patch: object,
  ): Promise<Plain<T> | null> {
    if (!isValidId(id)) return null;
    const updated = await this.model
      .findOneAndUpdate(
        this.scoped(scope, { _id: id, version }),
        { $set: patch, $inc: { version: 1 } },
        { new: true },
      )
      .lean();
    return this.toPlain(updated);
  }
}
