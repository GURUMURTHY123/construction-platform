import { isValidId } from '../../common/ids';
import { toPage } from '../../common/pagination';
import type { Page, PageRequest } from '../../common/pagination';
import { OrganizationModel } from './organizations.schema';
import type { OrganizationDoc } from './organizations.schema';

export type Organization = OrganizationDoc & { id: string };

type StoredOrganization = OrganizationDoc & { _id: unknown; __v?: number };

const toPlain = (doc: StoredOrganization | null): Organization | null => {
  if (!doc) return null;
  const { _id, __v: _version, ...rest } = doc;
  return { id: String(_id), ...rest };
};

/** Organizations are the tenants themselves, so this repository is not tenant-scoped. */
export class OrganizationRepository {
  async insert(data: Omit<OrganizationDoc, 'createdAt' | 'updatedAt'>): Promise<Organization> {
    const created = await OrganizationModel.create(data);
    return toPlain(created.toObject()) as Organization;
  }

  async findById(id: string): Promise<Organization | null> {
    if (!isValidId(id)) return null;
    return toPlain(await OrganizationModel.findById(id).lean());
  }

  async page(filter: object, req: PageRequest): Promise<Page<Organization>> {
    const [rows, total] = await Promise.all([
      OrganizationModel.find(filter)
        .sort({ ...req.sort, _id: 1 })
        .skip((req.page - 1) * req.limit)
        .limit(req.limit)
        .lean(),
      OrganizationModel.countDocuments(filter),
    ]);
    return toPage(
      rows.map((r) => toPlain(r) as Organization),
      total,
      req,
    );
  }

  async update(
    id: string,
    patch: Partial<Omit<OrganizationDoc, 'slug' | 'createdAt' | 'updatedAt'>>,
  ) {
    if (!isValidId(id)) return null;
    return toPlain(
      await OrganizationModel.findByIdAndUpdate(id, { $set: patch }, { new: true }).lean(),
    );
  }

  async delete(id: string): Promise<void> {
    await OrganizationModel.deleteOne({ _id: id });
  }
}
