import { MaterialModel } from '../../modules/materials/materials.schema';

/**
 * Database-level guard, the Mongo equivalent of a SQL CHECK constraint. Even a bug in the application, or
 * someone with a shell, cannot write stock numbers that break the invariant 0 <= reserved <= onHand.
 */
export async function applyCollectionValidators(): Promise<void> {
  await MaterialModel.createCollection().catch(() => undefined); // already exists is fine
  await MaterialModel.db.db!.command({
    collMod: MaterialModel.collection.collectionName,
    validator: {
      $expr: { $and: [{ $gte: ['$reserved', 0] }, { $gte: ['$onHand', '$reserved'] }] },
    },
    validationLevel: 'strict',
    validationAction: 'error',
  });
}
