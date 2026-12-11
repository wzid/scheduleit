// Run before the E2E web server starts (see playwright.config.ts). Creates a throwaway SQLite database for the E2E web server. The server is
// started with TURSO_DB_URL=file:... so the real Turso database is never used.
import { createClient } from '@libsql/client';
import { mkdirSync, rmSync } from 'node:fs';
import { E2E_DB_FILE } from './env.ts';

async function createDb() {
  mkdirSync('e2e/.tmp', { recursive: true });
  rmSync(E2E_DB_FILE, { force: true });
  const db = createClient({ url: 'file:' + E2E_DB_FILE });
  await db.executeMultiple(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE events (
      id text PRIMARY KEY NOT NULL,
      name text NOT NULL,
      date_type text NOT NULL,
      time_zone text NOT NULL,
      start_time integer NOT NULL,
      end_time integer NOT NULL,
      dates text,
      days text,
      created_at integer DEFAULT (cast (unixepoch() as int)) NOT NULL
    );
    CREATE TABLE users (
      id text PRIMARY KEY NOT NULL,
      event_id text NOT NULL REFERENCES events(id),
      name text NOT NULL,
      password text,
      availability text,
      created_at integer DEFAULT (cast (unixepoch() as int)) NOT NULL
    );
  `);
  db.close();
}

await createDb();
