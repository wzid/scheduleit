import { db } from '$lib/db';
import { users } from '$lib/db/schema';
import { eq } from 'drizzle-orm';
import { verify } from 'argon2';

export async function isAuthenticated(userId: string, password?: string | null) {
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!user) {
    return false;
  }
  // sign-up trims the password before hashing it, so do the same here
  if (user.password && (!password || !(await verify(user.password, password.trim())))) {
    return false;
  }
  return true;
}
