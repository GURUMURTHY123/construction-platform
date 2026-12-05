import mongoose from 'mongoose';
import { applyCollectionValidators } from './validators';

/**
 * Index declarations live next to each schema; this builds every registered model's indexes and waits for
 * them, so unique constraints are enforced from the first request (and in tests).
 */
export async function ensureIndexes(): Promise<void> {
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  await applyCollectionValidators();
}
