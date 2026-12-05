import mongoose from 'mongoose';
import type { Env } from '../config/env';

/**
 * Empties every collection that belongs to a registered model, in the database this process is connected
 * to. It never drops the database or touches other databases on the server, and it keeps the collections
 * (and their validators); indexes are rebuilt afterwards by ensureIndexes().
 */
export async function resetDatabase(env: Env): Promise<void> {
  refuseInProduction(env);
  for (const model of Object.values(mongoose.models)) {
    // The driver collection, not the model: the audit log model deliberately refuses deletes.
    await model.collection.deleteMany({});
  }
}

export function refuseInProduction(env: Env): void {
  if (env.NODE_ENV === 'production') {
    throw new Error('The seeder creates demo data and must never run with NODE_ENV=production');
  }
}
