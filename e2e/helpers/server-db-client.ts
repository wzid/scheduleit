// What the server gets for '@libsql/client/web' in an e2e build (see vite.config.ts).
import { building } from '$app/environment';
import { createClient as createFileClient, type Config } from '@libsql/client';

/**
 * Waits for a lock like the tests' own connections do. Without it, an INSERT that met one of their
 * writes failed at once, and the statement it left open broke the next page loads as well. Turso,
 * over HTTP, has neither problem.
 */
export function createClient(config: Config) {
  const client = createFileClient(config);
  // the build loads this too, in a worker it then stops: do not leave a query running there
  if (!building) void client.execute('PRAGMA busy_timeout = 5000');
  return client;
}
