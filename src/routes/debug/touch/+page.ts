import { dev } from '$app/environment';
import { env } from '$env/dynamic/public';
import { error } from '@sveltejs/kit';

// Debug/fixture page: no database, renders the real selection components with
// props taken from the query string, and logs every pointer/touch/mouse event.
// Only served in `vite dev` or when PUBLIC_DEBUG_ROUTES=1 (used by Playwright).
export const ssr = false;

export const load = () => {
  if (!dev && env.PUBLIC_DEBUG_ROUTES !== '1') {
    error(404, 'Not found');
  }
};
