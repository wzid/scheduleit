// Every constant the benchmark depends on. FROZEN: see docs/PERFORMANCE.md.

/** Simulated network and device. Applied to every target alike. */
export const PROFILES = {
  // "Unthrottled desktop": loopback, no bandwidth cap, full CPU. Third parties keep the RTT
  // measured from the development machine, because they are never on the visitor's loopback.
  desktop: {
    rttMs: 0,
    thirdPartyRttMs: 35,
    downKbps: Infinity,
    cpuSlowdown: 1,
    context: {
      viewport: { width: 1280, height: 900 },
      deviceScaleFactor: 1,
      isMobile: false,
      hasTouch: false
    }
  },
  // Lighthouse's mobile preset ("slow 4G" + 4x CPU), on a Pixel 7 sized screen. Unlike Lighthouse,
  // latency is applied to the TCP connection, so handshakes and slow start cost real round trips.
  phone: {
    rttMs: 150,
    thirdPartyRttMs: 150,
    downKbps: 1638.4,
    cpuSlowdown: 4,
    context: {
      viewport: { width: 412, height: 839 },
      deviceScaleFactor: 2.625,
      isMobile: true,
      hasTouch: true,
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'
    }
  }
};

/** Delay added to every HTTP request the app server makes to Turso (one per round trip). */
export const DB_LATENCY_MS = 20;
/** Same for Upstash (rate limiting on writes). */
export const REDIS_LATENCY_MS = 20;
/** Time a third-party server takes to answer, on top of its RTT. */
export const THIRD_PARTY_THINK_MS = 10;

/** TCP model. */
export const MSS = 1460;
export const INITIAL_CWND = 10 * MSS;
export const MAX_CWND = 4 * 1024 * 1024;

/** Compression at the edge, like Vercel's (brotli for text). */
export const BROTLI_QUALITY = 5;

export const VIEWER_TIME_ZONE = 'America/Chicago';

export const HOSTS = {
  app: 'scheduleit.bench',
  font: 'rsms.me',
  analytics: 'pa.aelew.dev'
};

/** A page is settled when nothing was in flight and no long task ran for this long. */
export const QUIET_MS = 1000;
export const SETTLE_TIMEOUT_MS = 45_000;

export const EVENTS = {
  small: { id: 'bench-small', cells: 3 * 8 * 4 },
  heavy: { id: 'bench-heavy', cells: 20 * 24 * 4 }
};

export const PAGES = {
  create: { path: '/', kind: 'create' },
  small: { path: `/e/${EVENTS.small.id}`, kind: 'event', cells: EVENTS.small.cells },
  heavy: { path: `/e/${EVENTS.heavy.id}`, kind: 'event', cells: EVENTS.heavy.cells }
};

/** Grid cells in either mode, on any version (main has no data attributes in view mode). */
export const CELL = '[data-slot], [data-day-index], .h-2\\.5.w-20';
export const VIEW_CELL = '[data-slot], .h-2\\.5.w-20:not([data-day-index])';
export const EDIT_CELL = '[data-day-index]';
