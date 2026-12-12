// Version 2 of the benchmark: bench/run.mjs with the editing steps of ./interactions.mjs. See
// README.md for why. Everything else is imported from the frozen bench/ directory.
//
//   node bench-v2/run.mjs --targets before=9bf0482,after=HEAD,floor --rounds 10 --out results.json
//
//   --targets   name=<commit | directory | floor | floor-cached>, comma separated
//   --rounds    samples per metric (default 10)
//   --profiles  desktop,phone            --pages  create,small,heavy
//   --visits    load,probe,interactions,navigation
//   --out       raw results (default bench-results/<time>.json)
import { execFileSync, fork } from 'node:child_process';
import { createHash, createPublicKey } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, release, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import * as config from '../bench/config.mjs';
import { coldAndWarm, createToEvent } from '../bench/measure.mjs';
import { printReport } from '../bench/report.mjs';
import { prepare } from '../bench/targets.mjs';
import { interactions } from './interactions.mjs';

const { values: options } = parseArgs({
  options: {
    targets: { type: 'string' },
    rounds: { type: 'string', default: '10' },
    profiles: { type: 'string', default: 'desktop,phone' },
    pages: { type: 'string', default: 'create,small,heavy' },
    visits: { type: 'string', default: 'load,probe,interactions,navigation' },
    out: { type: 'string' }
  }
});
if (!options.targets) throw new Error('--targets is required, e.g. --targets before=HEAD,floor');
const list = (s) => s.split(',').filter(Boolean);
const visits = new Set(list(options.visits));

const here = dirname(fileURLToPath(import.meta.url));
const v1 = join(here, '../bench');
const work = join(tmpdir(), 'scheduleit-bench');
mkdirSync(work, { recursive: true });
const started = new Date();
const out = resolve(
  options.out ?? `bench-results/${started.toISOString().slice(0, 19).replaceAll(':', '-')}.json`
);
mkdirSync(dirname(out), { recursive: true });

// a throwaway certificate: service workers and HTTP/2 need one the browser accepts
execFileSync(
  'openssl',
  [
    ...['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes'],
    ...['-days', '2', '-subj', '/CN=scheduleit.bench'],
    ...['-addext', `subjectAltName=${Object.values(config.HOSTS).map((h) => `DNS:${h}`)}`],
    ...['-keyout', join(work, 'key.pem'), '-out', join(work, 'cert.pem')]
  ],
  { stdio: 'ignore' }
);
const spki = createHash('sha256')
  .update(
    createPublicKey(readFileSync(join(work, 'cert.pem'))).export({ type: 'spki', format: 'der' })
  )
  .digest('base64');

async function startTarget(spec) {
  const child = fork(join(v1, 'edge.mjs'), [JSON.stringify(spec), work]);
  const pending = new Map();
  let next = 0;
  const ports = await new Promise((resolvePorts, reject) => {
    child.on('message', (message) => {
      if (message.ready) return resolvePorts(message.ports);
      pending.get(message.id)(message.result);
      pending.delete(message.id);
    });
    child.on('exit', (code) => reject(new Error(`edge of ${spec.name} exited (${code})`)));
  });
  const edge = {
    send: (command, args) =>
      new Promise((done) => {
        const id = next++;
        pending.set(id, done);
        child.send({ id, command, args });
      })
  };
  const map = Object.entries(config.HOSTS).map(
    ([key, host]) => `MAP ${host}:443 127.0.0.1:${ports[key]}`
  );
  const browser = await chromium.launch({
    args: [
      // nothing may leave this machine
      `--host-resolver-rules=${[...map, 'MAP * ~NOTFOUND', 'EXCLUDE 127.0.0.1'].join(',')}`,
      `--ignore-certificate-errors-spki-list=${spki}`
    ]
  });
  return {
    ...spec,
    edge,
    browser,
    async stop() {
      await browser.close();
      child.removeAllListeners('exit');
      child.disconnect();
    }
  };
}

const specs = list(options.targets).map((t) => prepare(t, work));
const targets = [];
for (const spec of specs) targets.push(await startTarget(spec));

const results = {
  meta: {
    started: started.toISOString(),
    command: process.argv.slice(2).join(' '),
    cpu: cpus()[0].model,
    cores: cpus().length,
    os: `${process.platform} ${release()}`,
    node: process.version,
    chromium: targets[0].browser.version(),
    targets: specs.map(({ name, source }) => ({ name, source })),
    config: JSON.parse(JSON.stringify(config, (_, v) => (v === Infinity ? 'unlimited' : v))),
    benchVersion: 2,
    benchHashes: Object.fromEntries(
      [v1, here].flatMap((dir) =>
        readdirSync(dir)
          .sort()
          .map((f) => [
            `${dir === v1 ? 'bench' : 'bench-v2'}/${f}`,
            createHash('sha256')
              .update(readFileSync(join(dir, f)))
              .digest('hex')
          ])
      )
    ),
    loadAverage: []
  },
  /** samples[target]["profile/page/visit/metric"] = [one number per round] */
  samples: Object.fromEntries(targets.map((t) => [t.name, {}])),
  errors: []
};

function record(target, prefix, metrics) {
  const samples = results.samples[target.name];
  for (const [metric, value] of Object.entries(metrics)) {
    if (typeof value === 'number') (samples[`${prefix}/${metric}`] ??= []).push(value);
  }
}

async function attempt(target, prefix, fn) {
  try {
    const result = await fn();
    for (const [visit, metrics] of Object.entries(result)) {
      record(target, `${prefix}/${visit}`, metrics);
    }
  } catch (error) {
    const message = `${target.name} ${prefix}: ${error.message.split('\n')[0]}`;
    results.errors.push(message);
    console.error(message);
  }
}

async function round(target, profileName) {
  const profile = config.PROFILES[profileName];
  const { browser, edge } = target;
  await edge.send('profile', { name: profileName });
  for (const pageName of list(options.pages)) {
    const page = config.PAGES[pageName];
    for (const visit of ['load', 'probe']) {
      if (!visits.has(visit)) continue;
      await attempt(target, `${profileName}/${pageName}`, () =>
        coldAndWarm(browser, edge, profile, page, visit)
      );
    }
  }
  if (visits.has('navigation')) {
    await attempt(target, `${profileName}/create`, async () => ({
      action: await createToEvent(browser, edge, profile)
    }));
  }
  if (visits.has('interactions')) {
    await attempt(target, `${profileName}/heavy`, async () => ({
      action: await interactions(browser, edge, profile, target)
    }));
  }
}

const rounds = Number(options.rounds);
// round 0 warms up the servers and the browsers; its numbers are thrown away
for (let i = 0; i <= rounds; i++) {
  results.meta.loadAverage.push(Number(loadavg()[0].toFixed(2)));
  for (const profileName of list(options.profiles)) {
    if (i === 0 && profileName !== list(options.profiles)[0]) continue;
    for (let k = 0; k < targets.length; k++) {
      await round(targets[(i + k) % targets.length], profileName); // rotate who goes first
    }
  }
  if (i === 0) {
    for (const t of targets) results.samples[t.name] = {};
    results.errors = [];
  }
  writeFileSync(out, JSON.stringify(results, null, 1));
  console.log(`round ${i}/${rounds} done, ${Math.round((Date.now() - started) / 1000)} s`);
}
for (const t of targets) await t.stop();
results.meta.finished = new Date().toISOString();
writeFileSync(out, JSON.stringify(results, null, 1));
printReport(results);
console.log(`\nraw results: ${out}`);
process.exit(0);
