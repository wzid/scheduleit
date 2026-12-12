import { db } from '$lib/db';
import { events, users } from '$lib/db/schema';
import { isAvailabilityFor } from '$lib/schemas';
import { json, type RequestHandler } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import { isAuthenticated } from '../utils';
import { isRateLimited, limiters, RATE_LIMIT_ERROR } from '$lib/ratelimit';

export const POST: RequestHandler = async ({ request }) => {
  const { eventId, userId, availability, password } = await request.json();

  if (!eventId || !userId || !availability) {
    return json(
      {
        success: false,
        error: 'Invalid parameters'
      },
      { status: 400 }
    );
  }

  if (await isRateLimited(limiters.recordAvailability, request, 'record_availability')) {
    return json(
      {
        success: false,
        error: RATE_LIMIT_ERROR
      },
      { status: 429 }
    );
  }

  if (!(await isAuthenticated(userId, password))) {
    return json(
      {
        success: false,
        error: 'Invalid user ID or password'
      },
      { status: 401 }
    );
  }

  const event = await db.query.events.findFirst({ where: eq(events.id, eventId) });
  if (!event || !isAvailabilityFor(event, availability)) {
    return json(
      {
        success: false,
        error: 'This does not match the event. Please reload the page.'
      },
      { status: 400 }
    );
  }

  await db
    .update(users)
    .set({ availability })
    .where(and(eq(users.eventId, eventId), eq(users.id, userId)));

  return json({ success: true });
};
