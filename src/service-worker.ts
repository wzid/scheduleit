/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

// Repeat visits without waiting for the network.
//
// - Scripts, styles and the main font: from the cache. Their names change when they change.
// - The create page: from the cache, if it was made today (it has a calendar in it).
// - An event page seen before: its beginning (layout, event name, buttons) never changes, so it is
//   sent from the cache at once. The rest, with everybody's availability, always comes from the
//   server. Availability is never stored here.
//
// A new deployment installs a new worker with its own cache. It takes over once the pages of the
// old version are closed, so those keep finding their files.
import { build, version } from '$service-worker';

const worker = self as unknown as ServiceWorkerGlobalScope;
const CACHE = `v-${version}`;
// all scripts and styles, and of the fonts the two that every page shows
const ASSETS = new Set(
  build.filter((path) => !path.endsWith('.woff2') || /latin(-italic)?\./.test(path))
);

/** Everything before this in an event page stays the same for as long as the event exists. */
const LIVE = '<div data-live';
const EVENT = /^\/e\/[^/]+$/;
const MAX_EVENTS = 50;

worker.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => Promise.all([cache.addAll(['/', ...ASSETS]), rememberOpenEvents(cache)]))
  );
});

/** The first visit to an event starts before there is a worker, so look at what is open. */
async function rememberOpenEvents(cache: Cache) {
  const pages = await worker.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const { url } of pages) {
    const { pathname } = new URL(url);
    if (!EVENT.test(pathname)) continue;
    // force-cache: the browser still has what it just showed
    const response = await fetch(pathname, { cache: 'force-cache' }).catch(() => null);
    if (response?.ok) await remember(cache, pathname, await response.text());
  }
}

worker.addEventListener('activate', (event) => {
  const old = caches.keys().then((keys) => keys.filter((key) => key !== CACHE));
  event.waitUntil(old.then((keys) => Promise.all(keys.map((key) => caches.delete(key)))));
});

worker.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== 'GET' || origin !== worker.location.origin) return;

  if (ASSETS.has(pathname)) {
    event.respondWith(caches.match(pathname).then((hit) => hit ?? fetch(request)));
  } else if (request.mode === 'navigate') {
    if (pathname === '/') event.respondWith(createPage(event));
    else if (EVENT.test(pathname)) event.respondWith(eventPage(event, pathname));
  }
});

async function createPage(event: FetchEvent): Promise<Response> {
  const cache = await caches.open(CACHE);
  const cached = await cache.match('/');
  const madeOn = new Date(cached?.headers.get('date') ?? 0).toDateString();
  if (cached && madeOn === new Date().toDateString()) return cached;
  try {
    const fresh = await fetch(event.request);
    if (fresh.ok) event.waitUntil(cache.put('/', fresh.clone()));
    return fresh;
  } catch (offline) {
    if (cached) return cached;
    throw offline;
  }
}

async function eventPage(event: FetchEvent, path: string): Promise<Response> {
  const network = fetch(event.request);
  network.catch(() => {}); // handled below
  const cache = await caches.open(CACHE);
  const start = await (await cache.match(path))?.text();

  if (start === undefined) {
    const response = await network;
    if (response.ok)
      event.waitUntil(
        response
          .clone()
          .text()
          .then((html) => remember(cache, path, html))
      );
    return response;
  }

  const encoder = new TextEncoder();
  const body = new ReadableStream({
    async start(controller) {
      const send = (html: string) => controller.enqueue(encoder.encode(html));
      send(start);
      try {
        const response = await network;
        const html = await response.text();
        if (response.ok && html.startsWith(start)) {
          send(html.slice(start.length));
        } else {
          // a new version of the site, or the event is gone: begin again without the cache
          await cache.delete(path);
          send('<script>location.reload()</script>');
        }
      } catch {
        send(
          '<p class="invalid">Could not load this event. Check your connection and try again.</p>'
        );
      }
      controller.close();
    }
  });
  return new Response(body, { headers: { 'content-type': 'text/html; charset=utf-8' } });
}

async function remember(cache: Cache, path: string, html: string) {
  const end = html.indexOf(LIVE);
  if (end === -1) return;
  await cache.put(path, new Response(html.slice(0, end)));
  const events = (await cache.keys()).filter(({ url }) => new URL(url).pathname.startsWith('/e/'));
  await Promise.all(events.slice(0, -MAX_EVENTS).map((old) => cache.delete(old)));
}
