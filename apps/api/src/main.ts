import { createServer } from 'node:http';
import { createApp } from './app';
import { loadEnv } from './config/env';
import { buildContainer } from './container';
import { connectDb, disconnectDb } from './infrastructure/db/connect';
import { ensureIndexes } from './infrastructure/db/indexes';

async function main() {
  const env = loadEnv();
  await connectDb(env.MONGO_URI);
  const container = buildContainer(env);
  await ensureIndexes();

  const server = createServer(createApp(container));
  container.infrastructure.gateway.attach(server);

  // Deadline warnings: every 10 minutes (each warning is de-duplicated per day).
  const scanTimer = setInterval(
    () => {
      container.services.deadlineScanner
        .scan()
        .catch((error) => console.error('deadline scan failed', error));
    },
    10 * 60 * 1000,
  );
  scanTimer.unref();

  server.listen(env.PORT, () => {
    console.log(`API listening on http://localhost:${env.PORT}/api/v1`);
  });

  // Stop accepting connections, let in-flight requests finish, then close the database.
  const shutdown = (signal: string) => {
    console.log(`${signal} received, shutting down`);
    server.close(async () => {
      await container.infrastructure.gateway.close();
      await disconnectDb();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((error) => {
  console.error('Failed to start:', error instanceof Error ? error.message : error);
  process.exit(1);
});
