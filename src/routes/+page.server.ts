import { superValidate } from 'sveltekit-superforms/server';
import { zod } from 'sveltekit-superforms/adapters';
import { db } from '$lib/db';
import { events } from '$lib/db/schema';
import { eventSchema } from '$lib/schemas';
import { eq } from 'drizzle-orm';
import { fail } from 'sveltekit-superforms/client';
import { isRateLimited, limiters, RATE_LIMIT_ERROR } from '$lib/ratelimit';

export const load = async () => {
  const form = await superValidate(zod(eventSchema));
  return { form };
};

export const actions = {
  default: async ({ request }: { request: Request }) => {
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

    const result = await db
      .insert(events)
      .values({ id, ...data })
      .returning({ id: events.id });

    return { form, eventId: result[0].id };
  }
};
