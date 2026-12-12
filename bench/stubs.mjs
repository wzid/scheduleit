// Local stand-ins for everything the app talks to: Turso, Upstash, the font host and analytics.
// The app code under test is an unmodified production build; only its environment points here.
import http from 'node:http';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DB_LATENCY_MS, REDIS_LATENCY_MS, THIRD_PARTY_THINK_MS } from './config.mjs';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function body(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString();
}

const listen = (server) =>
  new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }))
  );

// --- Turso: Hrana v2 JSON over HTTP, what @libsql/client/web speaks --------------------------

const toSqlite = (v) =>
  v.type === 'null' ? null : v.type === 'integer' ? Number(v.value) : v.value;
const fromSqlite = (v) =>
  v === null
    ? { type: 'null' }
    : typeof v === 'number'
      ? Number.isInteger(v)
        ? { type: 'integer', value: String(v) }
        : { type: 'float', value: v }
      : { type: 'text', value: String(v) };

function execute(db, stmt, sqlById) {
  const sql = stmt.sql ?? sqlById.get(stmt.sql_id);
  // one statement at a time on one connection: transactions are implicit
  if (/^\s*(begin|commit|rollback|pragma)/i.test(sql)) {
    return { cols: [], rows: [], affected_row_count: 0, last_insert_rowid: null };
  }
  const prepared = db.prepare(sql);
  const args = (stmt.args ?? []).map(toSqlite);
  if (!prepared.reader) {
    const { changes } = prepared.run(...args);
    return { cols: [], rows: [], affected_row_count: changes, last_insert_rowid: null };
  }
  const cols = prepared.columns().map((c) => ({ name: c.name, decltype: c.type ?? null }));
  const rows = prepared
    .raw(true)
    .all(...args)
    .map((row) => row.map(fromSqlite));
  return { cols, rows, affected_row_count: 0, last_insert_rowid: null };
}

function holds(condition, results) {
  if (!condition) return true;
  if (condition.type === 'ok') return results[condition.step] != null;
  if (condition.type === 'error') return results[condition.step] == null;
  if (condition.type === 'not') return !holds(condition.cond, results);
  if (condition.type === 'and') return condition.conds.every((c) => holds(c, results));
  if (condition.type === 'or') return condition.conds.some((c) => holds(c, results));
  return true;
}

export function startDatabase(db, stats) {
  return listen(
    http.createServer({ keepAliveTimeout: 120_000 }, async (req, res) => {
      const { requests = [] } = JSON.parse((await body(req)) || '{}');
      stats.dbTrips++;
      await wait(DB_LATENCY_MS);
      const sqlById = new Map();
      const results = requests.map((r) => {
        try {
          if (r.type === 'execute') {
            const result = execute(db, r.stmt, sqlById);
            return { type: 'ok', response: { type: 'execute', result } };
          }
          if (r.type === 'batch') {
            const step_results = [];
            for (const step of r.batch.steps) {
              step_results.push(
                holds(step.condition, step_results) ? execute(db, step.stmt, sqlById) : null
              );
            }
            const result = { step_results, step_errors: step_results.map(() => null) };
            return { type: 'ok', response: { type: 'batch', result } };
          }
          if (r.type === 'store_sql') sqlById.set(r.sql_id, r.sql);
          return { type: 'ok', response: { type: r.type } };
        } catch (error) {
          console.error('bench database:', error);
          return { type: 'error', error: { message: String(error) } };
        }
      });
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ baton: null, base_url: null, results }));
    })
  );
}

// --- Upstash: every rate limit check passes ---------------------------------------------------

export function startRedis(stats) {
  return listen(
    http.createServer({ keepAliveTimeout: 120_000 }, async (req, res) => {
      const command = JSON.parse((await body(req)) || '[]');
      stats.redisTrips++;
      await wait(REDIS_LATENCY_MS);
      res.setHeader('content-type', 'application/json');
      const many = /pipeline|multi-exec/.test(req.url);
      res.end(JSON.stringify(many ? command.map(() => ({ result: 1 })) : { result: 100 }));
    })
  );
}

// --- Third parties, with the sizes and cache headers the real ones sent on 2026-12-12 ----------

const require = createRequire(import.meta.url);
const interDir = join(dirname(require.resolve('inter-ui/package.json')), 'variable');
const FONT = readFileSync(join(interDir, 'InterVariable.woff2')); // the same 352,240 byte file

const face = (family, style, weight, file) =>
  `@font-face { font-family:${family}; font-style:${style}; font-weight:${weight}; font-display:swap; src:url("font-files/${file}.woff2?v=4.1") format("woff2"); }`;
const INTER_CSS = [
  face('InterVariable', 'normal', '100 900', 'InterVariable'),
  face('InterVariable', 'italic', '100 900', 'InterVariable-Italic'),
  face("'Inter var'", 'normal', '100 900', 'InterVariable'),
  face("'Inter var'", 'italic', '100 900', 'InterVariable-Italic'),
  ...['Inter', 'InterDisplay'].flatMap((family) =>
    'Thin ExtraLight Light Regular Medium SemiBold Bold ExtraBold Black'
      .split(' ')
      .flatMap((name, i) => [
        face(family, 'normal', (i + 1) * 100, `${family}-${name}`),
        face(family, 'italic', (i + 1) * 100, `${family}-${name}Italic`)
      ])
  )
].join('\n');

// 6,198 bytes, like the Plausible script, and like it posts one page view. (The real script skips
// automated browsers, so it would not be measured.)
const ANALYTICS_BODY = `fetch('https://pa.aelew.dev/api/event',{method:'POST',headers:{'Content-Type':'text/plain'},keepalive:true,body:JSON.stringify({n:'pageview',u:location.href})}).catch(function(){});`;
const ANALYTICS_JS = ANALYTICS_BODY + '/*' + 'x'.repeat(6198 - ANALYTICS_BODY.length - 4) + '*/';

export function startThirdParties() {
  return listen(
    http.createServer(async (req, res) => {
      await body(req);
      await wait(THIRD_PARTY_THINK_MS);
      res.setHeader('access-control-allow-origin', '*');
      if (req.url.startsWith('/inter/inter.css')) {
        res.setHeader('content-type', 'text/css; charset=utf-8');
        res.setHeader('content-encoding', 'gzip');
        res.setHeader('cache-control', 'max-age=14400');
        res.end(zlib.gzipSync(INTER_CSS));
      } else if (req.url.startsWith('/inter/font-files/')) {
        res.setHeader('content-type', 'font/woff2');
        res.setHeader('cache-control', 'max-age=2678400');
        res.end(FONT);
      } else if (req.url.startsWith('/js/')) {
        res.setHeader('content-type', 'application/javascript');
        res.setHeader('cache-control', 'public, max-age=14400, no-transform');
        res.end(ANALYTICS_JS);
      } else {
        res.statusCode = 202;
        res.end('ok');
      }
    })
  );
}
