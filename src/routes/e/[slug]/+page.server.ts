import { error } from '@sveltejs/kit';
import { db } from '$lib/db';
import { events, users } from '$lib/db/schema';
import { eq, isNotNull, SQL } from 'drizzle-orm';
import { isTimeZone } from '$lib/schemas';

export async function load({ params, request }: { params: { slug: string }; request: Request }) {
  // one round trip to the database for both
  const [event, eventUsers] = await db.batch([
    db.query.events.findFirst({ where: eq(events.id, params.slug) }),
    db
      .select({
        id: users.id,
        name: users.name,
        availability: users.availability,
        hasPassword: isNotNull(users.password) as SQL<0 | 1>
      })
      .from(users)
      .where(eq(users.eventId, params.slug))
  ]);
  if (!event) {
    throw error(404, `Could not find event with ID ${params.slug}`);
  }

  // Best guesses for the first paint only; the browser's own values take over once it runs.
  const visitorTimeZone = request.headers.get('x-vercel-ip-timezone');
  const visitor = {
    timeZone: visitorTimeZone && isTimeZone(visitorTimeZone) ? visitorTimeZone : null,
    isPhone: /Mobi/i.test(request.headers.get('user-agent') ?? '')
  };

  return { event, users: eventUsers, visitor };
}
