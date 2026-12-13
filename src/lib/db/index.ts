import { drizzle } from 'drizzle-orm/libsql';
import { createClient } from '@libsql/client/web';
import { env } from '$env/dynamic/private';
import * as schema from './schema';

// `!`: without a .env file (as on GitHub) the type checker cannot know that it is set
const client = createClient({ url: env.TURSO_DB_URL!, authToken: env.TURSO_DB_AUTH_TOKEN });

export const db = drizzle(client, { schema });
