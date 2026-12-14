import { error } from '@sveltejs/kit';
import { db } from '$lib/db';
import { events, users } from '$lib/db/schema';
import { eq, isNotNull, SQL } from 'drizzle-orm';
import { justCreated } from '$lib/server/justCreated';
import { isTimeZone } from '$lib/schemas';

function fromDatabase(id: string) {
  // one round trip to the database for both
  return db.batch([
    db.query.events.findFirst({ where: eq(events.id, id) }),
    db
      .select({
        id: users.id,
        name: users.name,
        availability: users.availability,
        hasPassword: isNotNull(users.password) as SQL<0 | 1>
      })
      .from(users)
      .where(eq(users.eventId, id))
  ]);
}

export async function load({ params, request }: { params: { slug: string }; request: Request }) {
  const created = justCreated.get(params.slug);
  const [event, eventUsers] = created ? [created, []] : await fromDatabase(params.slug);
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
