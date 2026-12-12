import type { RequestEvent } from '@sveltejs/kit';
import { superValidate } from 'sveltekit-superforms/server';
import { zod } from 'sveltekit-superforms/adapters';
import { db } from '$lib/db';
import { events } from '$lib/db/schema';
import { eventSchema } from '$lib/schemas';
import { eq } from 'drizzle-orm';
import { fail } from 'sveltekit-superforms/client';
import { justCreated } from '$lib/server/justCreated';
import { isRateLimited, limiters, RATE_LIMIT_ERROR } from '$lib/ratelimit';

export const actions = {
  default: async ({ request, fetch }: RequestEvent) => {
    const form = await superValidate(request, zod(eventSchema));
    if (!form.valid) {
      return fail(400, { form });
    }

    const { id: rawId, ...data } = form.data;
    const id = rawId === '' ? undefined : rawId;

    const [rateLimited, existingEvent] = await Promise.all([
      isRateLimited(limiters.createEvent, request, 'create_event'),
      id ? db.query.events.findFirst({ where: eq(events.id, id) }) : undefined
    ]);
    if (rateLimited) {
      return fail(429, { form, error: RATE_LIMIT_ERROR });
    }
    if (existingEvent) {
      return fail(400, { form, error: 'That link is already taken. Try another one.' });
    }

    if (data.dateType === 'days') {
      data.dates = [];
    } else {
      data.days = [];
    }

    const [event] = await db
      .insert(events)
      .values({ id, ...data })
      .returning();

    // The browser goes to the event next. Sending along what that page will ask for saves it the
    // round trip. (This fetch does not leave the server. It needs the headers the page looks at.)
    const path = `/e/${event.id}`;
    const headers: Record<string, string> = {};
    for (const name of ['user-agent', 'x-vercel-ip-timezone']) {
      const value = request.headers.get(name);
      if (value) headers[name] = value;
    }
    justCreated.set(event.id, event);
    const pageData = await fetch(`${path}/__data.json`, { headers })
      .then((response) => (response.ok ? response.text() : null))
      .catch(() => null)
      .finally(() => justCreated.delete(event.id));

    return { form, path, pageData };
  }
};
