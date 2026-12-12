import { db } from '$lib/db';
import { users } from '$lib/db/schema';
import { eq } from 'drizzle-orm';
import { verify } from 'argon2';

export async function isAuthenticated(userId: string, password?: string | null) {
  return isPasswordOf(await db.query.users.findFirst({ where: eq(users.id, userId) }), password);
}

export async function isPasswordOf(
  user: typeof users.$inferSelect | undefined,
  password?: string | null
) {
  if (!user) {
    return false;
  }
  // sign-up trims the password before hashing it, so do the same here
  if (user.password && (!password || !(await verify(user.password, password.trim())))) {
    return false;
  }
  return true;
}
