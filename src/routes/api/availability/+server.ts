import { db } from '$lib/db';
import { events, users } from '$lib/db/schema';
import { isAvailabilityFor, personSchema } from '$lib/schemas';
import { json, type RequestHandler } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { hash } from 'argon2';
import { isAuthenticated } from '../utils';
import { isRateLimited, limiters, RATE_LIMIT_ERROR } from '$lib/ratelimit';

const refuse = (status: number, error: string) => json({ success: false, error }, { status });

/**
 * Save someone's times. With `userId`: change that person's times. With `name` instead: add that
 * person together with their times, so nobody is on the list before they have answered.
 */
export const POST: RequestHandler = async ({ request }) => {
  const { eventId, userId, name, availability, password } = await request.json();

  if (!eventId || !(userId || name) || !availability) {
    return refuse(400, 'Invalid parameters');
  }

  const limited = userId
    ? await isRateLimited(limiters.recordAvailability, request, 'record_availability')
    : await isRateLimited(limiters.addUser, request, 'add_user');
  if (limited) return refuse(429, RATE_LIMIT_ERROR);

  if (userId && !(await isAuthenticated(userId, password))) {
    return refuse(401, 'Invalid user ID or password');
  }

  const event = await db.query.events.findFirst({ where: eq(events.id, eventId) });
  if (!event || !isAvailabilityFor(event, availability)) {
    return refuse(400, 'This does not match the event. Please reload the page.');
  }

  if (userId) {
    await db
      .update(users)
      .set({ availability })
      .where(and(eq(users.eventId, eventId), eq(users.id, userId)));
    return json({ success: true });
  }

  const person = personSchema.safeParse({ name, password: password ?? '' });
  if (!person.success) return refuse(400, person.error.issues[0].message);

  const taken = await db.query.users.findFirst({
    where: and(eq(users.eventId, eventId), eq(users.name, person.data.name))
  });
  if (taken) return refuse(409, `${person.data.name} has already answered.`);

  const [user] = await db
    .insert(users)
    .values({
      eventId,
      name: person.data.name,
      password: person.data.password ? await hash(person.data.password) : null,
      availability
    })
    .returning({ id: users.id });
  return json({ success: true, userId: user.id });
};
