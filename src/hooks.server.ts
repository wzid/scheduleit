import type { Handle } from '@sveltejs/kit';

export const handle: Handle = async ({ event, resolve }) => {
  const response = await resolve(event);
  // The create page is the same for everyone, so Vercel's CDN may keep it for a while and answer
  // without starting a function. The browser itself always asks (max-age=0), and the calendar
  // corrects "today" when it hydrates. Event pages are never cached: they show live availability.
  if (event.route.id === '/' && event.request.method === 'GET' && response.status === 200) {
    response.headers.set(
      'cache-control',
      'public, max-age=0, s-maxage=600, stale-while-revalidate=3600'
    );
  }
  return response;
};
