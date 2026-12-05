import { loadEnv } from '../config/env';
import { connectDb, disconnectDb } from '../database/connect';
import { runSeeder } from './run-seeder';
import type { SeedSummary } from './seed-summary';

/**
 * Command line entry: `npm run seed` (refuses if data exists) or `npm run seed -- --reset`
 * (empties this database's collections first).
 */
async function main(): Promise<number> {
  const reset = process.argv.includes('--reset');
  const env = loadEnv();
  await connectDb(env.MONGO_URI);
  try {
    console.log(`Seeding ${env.MONGO_URI}${reset ? ' (reset)' : ''} ...`);
    const summary = await runSeeder(env, { reset });
    printSummary(summary, env.SEED_PASSWORD);
    return 0;
  } catch (error) {
    console.error('Seeding failed:', error instanceof Error ? error.message : error);
    return 1;
  } finally {
    await disconnectDb();
  }
}

function printSummary(summary: SeedSummary, password: string): void {
  console.log(`\nDone in ${(summary.elapsedMs / 1000).toFixed(1)} s.\n`);
  console.log('Documents per collection');
  for (const [collection, count] of Object.entries(summary.counts)) {
    console.log(`  ${collection.padEnd(22)} ${count}`);
  }

  const widths = { role: 20, email: 40, organization: 22 };
  console.log('\nDemo logins');
  console.log(
    `  ${'Role'.padEnd(widths.role)}${'Email'.padEnd(widths.email)}${'Organization'.padEnd(widths.organization)}Password`,
  );
  for (const login of summary.logins) {
    console.log(
      `  ${login.role.padEnd(widths.role)}${login.email.padEnd(widths.email)}${login.organization.padEnd(widths.organization)}${login.password}`,
    );
  }
  console.log(`\nEvery account above uses the same password: ${password}`);
}

main().then((code) => process.exit(code));
