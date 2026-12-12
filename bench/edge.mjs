// One target's world, in its own process: seeded database, stubs, HTTP/2 + TLS edge and the
// simulated network in front of it. Controlled over IPC by run.mjs.
// Usage: fork edge.mjs <spec json> <work dir>
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import http2 from 'node:http2';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { BROTLI_QUALITY, HOSTS, PROFILES, VIEWER_TIME_ZONE } from './config.mjs';
import { floorServer } from './floor.mjs';
import { Link, shapedPort } from './network.mjs';
import { openSeeded, reset } from './seed.mjs';
import { startDatabase, startRedis, startThirdParties } from './stubs.mjs';

const spec = JSON.parse(process.argv[2]);
const work = process.argv[3];
const origin = `https://${HOSTS.app}`;

let profile = PROFILES.desktop;
const stats = { dbTrips: 0, redisTrips: 0, inFlight: 0, lastActivity: 0, requests: [] };

const sqlite = openSeeded(join(work, `${spec.name}.db`));
const database = await startDatabase(sqlite, stats);
const redis = await startRedis(stats);
const thirdParties = await startThirdParties();

// --- the app server ---------------------------------------------------------------------------

let child;
async function startApp() {
  if (spec.floor) return floorServer(`http://127.0.0.1:${database.port}`, spec.floor === 'cached');
  child = spawn(
    process.execPath,
    [join(dirname(fileURLToPath(import.meta.url)), 'app-server.mjs'), spec.dir, origin],
    {
      cwd: work, // not the target: nothing may pick up a .env file
      stdio: ['ignore', 'pipe', 'inherit'],
      env: {
        PATH: process.env.PATH,
        NODE_ENV: 'production',
        TZ: 'UTC', // like Vercel
        TURSO_DB_URL: `http://127.0.0.1:${database.port}`,
        TURSO_DB_AUTH_TOKEN: 'bench',
        UPSTASH_REDIS_REST_URL: `http://127.0.0.1:${redis.port}`,
        UPSTASH_REDIS_REST_TOKEN: 'bench'
      }
    }
  );
  child.on('exit', (code) => {
    console.error(`app server of ${spec.name} exited (${code})`);
    process.exit(1);
  });
  return new Promise((resolve) => {
    child.stdout.on('data', (data) => {
      const port = /PORT (\d+)/.exec(String(data))?.[1];
      if (port) resolve(Number(port));
      else process.stderr.write(data);
    });
  });
}
const appPort = await startApp();

// --- the edge: TLS, HTTP/2, brotli ------------------------------------------------------------

const agent = new http.Agent({ keepAlive: true });
const COMPRESSIBLE = /^(text\/|application\/(javascript|json|manifest))|svg/;
const compressed = new Map(); // immutable files are compressed once, like on a CDN
const HOP = new Set(['connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'host']);

function forward(stream, headers, upstreamPort, host) {
  const url = headers[':path'];
  const entry = { host, url, method: headers[':method'], start: performance.now(), bytes: 0 };
  stats.requests.push(entry);
  stats.inFlight++;
  stream.on('close', () => {
    stats.inFlight--;
    stats.lastActivity = performance.now();
  });
  stream.on('error', () => {});

  const out = { host };
  for (const [name, value] of Object.entries(headers)) {
    if (!name.startsWith(':') && name !== 'accept-encoding') out[name] = value;
  }
  if (host === HOSTS.app) out['x-vercel-ip-timezone'] = VIEWER_TIME_ZONE;

  const request = http.request(
    { port: upstreamPort, host: '127.0.0.1', agent, path: url, method: entry.method, headers: out },
    (response) => {
      const reply = { ':status': response.statusCode };
      for (const [name, value] of Object.entries(response.headers)) {
        if (!HOP.has(name)) reply[name] = value;
      }
      entry.type = String(response.headers['content-type'] ?? '').split(';')[0];
      entry.status = response.statusCode;
      const count = (data) => (entry.bytes += data.length);
      const compress =
        COMPRESSIBLE.test(entry.type) &&
        !response.headers['content-encoding'] &&
        response.statusCode === 200 &&
        /\bbr\b/.test(headers['accept-encoding'] ?? '');
      if (stream.destroyed) return response.resume();
      if (!compress) {
        stream.respond(reply);
        response.on('data', count);
        return response.pipe(stream);
      }
      reply['content-encoding'] = 'br';
      reply.vary = 'accept-encoding';
      delete reply['content-length'];
      stream.respond(reply);
      if (compressed.has(url)) {
        response.resume();
        count(compressed.get(url));
        return stream.end(compressed.get(url));
      }
      const brotli = zlib.createBrotliCompress({
        params: { [zlib.constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY }
      });
      const keep = url.startsWith('/_app/immutable/') ? [] : null;
      brotli.on('data', (data) => {
        count(data);
        keep?.push(data);
      });
      brotli.on('end', () => keep && compressed.set(url, Buffer.concat(keep)));
      // send what there is whenever the app pauses, so streamed pages really stream
      response.on('data', (data) => {
        brotli.write(data);
        clearTimeout(entry.flush);
        entry.flush = setTimeout(() => !brotli.writableEnded && brotli.flush(), 1);
      });
      response.on('end', () => {
        clearTimeout(entry.flush);
        brotli.end();
      });
      brotli.pipe(stream);
    }
  );
  request.on('error', () => stream.destroy());
  stream.pipe(request);
}

async function edge(upstreamPort, host) {
  const server = http2.createSecureServer({
    key: readFileSync(join(work, 'key.pem')),
    cert: readFileSync(join(work, 'cert.pem')),
    allowHTTP1: false
  });
  server.on('stream', (stream, headers) => forward(stream, headers, upstreamPort, host));
  server.on('sessionError', () => {});
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return server.address().port;
}

const link = new Link();
const shaped = {
  app: await shapedPort(await edge(appPort, HOSTS.app), link, () => profile.rttMs),
  font: await shapedPort(
    await edge(thirdParties.port, HOSTS.font),
    link,
    () => profile.thirdPartyRttMs
  ),
  analytics: await shapedPort(
    await edge(thirdParties.port, HOSTS.analytics),
    link,
    () => profile.thirdPartyRttMs
  )
};

// --- control ----------------------------------------------------------------------------------

const commands = {
  profile({ name }) {
    profile = PROFILES[name];
    link.downKbps = profile.downKbps;
  },
  /** Start of a visit: seed data, no open connections, counters at zero. */
  begin({ keepData }) {
    for (const s of Object.values(shaped)) s.closeConnections();
    if (!keepData) reset(sqlite);
    link.bytesDown = 0;
    link.freeAt = 0;
    link.lastDelivery = 0;
    Object.assign(stats, { dbTrips: 0, redisTrips: 0, requests: [], lastActivity: 0 });
  },
  quiet: () => ({
    inFlight: stats.inFlight,
    quietFor: performance.now() - Math.max(stats.lastActivity, link.lastDelivery)
  }),
  stats: () => ({
    bytesDown: link.bytesDown,
    dbTrips: stats.dbTrips,
    redisTrips: stats.redisTrips,
    requests: stats.requests.map(({ flush, ...r }) => r)
  })
};

process.on('message', ({ id, command, args }) => {
  process.send({ id, result: commands[command](args ?? {}) ?? null });
});
process.on('disconnect', () => {
  child?.removeAllListeners('exit');
  child?.kill();
  process.exit(0);
});
process.send({
  ready: true,
  ports: Object.fromEntries(Object.entries(shaped).map(([k, s]) => [k, s.port]))
});
