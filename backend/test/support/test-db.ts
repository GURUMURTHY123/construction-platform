import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';

export const TEST_MONGO_BASE = process.env.TEST_MONGO_URI ?? 'mongodb://127.0.0.1:27017';

/**
 * Every test file gets its own database (unique name) so files can run in parallel and never see each
 * other's data. The database is dropped when the test file finishes.
 */
export async function connectTestDb(): Promise<{
  uri: string;
  dbName: string;
  close(): Promise<void>;
}> {
  const dbName = `construction_test_${randomBytes(6).toString('hex')}`;
  const uri = `${TEST_MONGO_BASE}/${dbName}`;
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  return {
    uri,
    dbName,
    async close() {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    },
  };
}
