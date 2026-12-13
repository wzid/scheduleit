// What the server gets for '@libsql/client/web' in an e2e build (see vite.config.ts).
import { building } from '$app/environment';
import type { Client, Config } from '@libsql/client';

// The build loads this too, in a worker thread. With the native SQLite library in there, the
// finished build sometimes never exited on GitHub, so it is only loaded to run the server.
const sqlite = building ? null : await import('@libsql/client');

/**
 * Waits for a lock like the tests' own connections do. Without it, an INSERT that met one of their
 * writes failed at once, and the statement it left open broke the next page loads as well. Turso,
 * over HTTP, has neither problem.
 */
export function createClient(config: Config): Client {
  if (!sqlite) return {} as Client; // the build asks the database nothing
  const client = sqlite.createClient(config);
  void client.execute('PRAGMA busy_timeout = 5000');
  return client;
}
