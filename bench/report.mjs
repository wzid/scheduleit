// Tables from raw results.
//   node bench/report.mjs results.json [--base <target>] [--spread]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function quantile(values, q) {
  const s = [...values].sort((a, b) => a - b);
  const at = (s.length - 1) * q;
  const low = Math.floor(at);
  return s[low] + (s[Math.min(low + 1, s.length - 1)] - s[low]) * (at - low);
}

const COUNTS = /\/(bytes|jsBytes|requests|domNodes|dbTrips)$/;
const format = (key, v) =>
  key.endsWith('/cls')
    ? v.toFixed(3)
    : /\/(bytes|jsBytes)$/.test(key)
      ? `${(v / 1000).toFixed(1)} kB`
      : COUNTS.test(key)
        ? String(Math.round(v))
        : `${v >= 100 ? v.toFixed(0) : v.toFixed(1)} ms`;

const ORDER = ['ttfb', 'fcp', 'lcp', 'content', 'usable', 'hydrated', 'load', 'tbt'];
const rank = (key) => ORDER.indexOf(key.split('/').at(-1)) + 1 || 99;

/** Markdown tables: median, 25-75% range and p95 per target, and the speed-up over `base`. */
export function printReport(results, base = Object.keys(results.samples)[0], spread = true) {
  const names = Object.keys(results.samples);
  const keys = [...new Set(names.flatMap((n) => Object.keys(results.samples[n])))];
  const groups = [...new Set(keys.map((k) => k.split('/').slice(0, 3).join('/')))];
  for (const group of groups) {
    console.log(`\n### ${group.replaceAll('/', ' · ')}\n`);
    console.log(`| metric | ${names.join(' | ')} |`);
    console.log(`| --- |${names.map(() => ' ---: |').join('')}`);
    const inGroup = keys.filter((k) => k.startsWith(group + '/')).sort((a, b) => rank(a) - rank(b));
    for (const key of inGroup) {
      const baseline = results.samples[base]?.[key];
      const cells = names.map((name) => {
        const values = results.samples[name][key];
        if (!values?.length) return 'n/a';
        const median = quantile(values, 0.5);
        let cell = format(key, median);
        if (spread && !COUNTS.test(key)) {
          const f = (q) => format(key, quantile(values, q)).replace(' ms', '');
          cell += ` (${f(0.25)}–${f(0.75)}, p95 ${f(0.95)})`;
        }
        if (name !== base && baseline?.length && median > 0) {
          const ratio = quantile(baseline, 0.5) / median;
          cell += ` **${ratio >= 10 ? ratio.toFixed(0) : ratio.toFixed(1)}x**`;
        }
        return cell;
      });
      console.log(`| ${key.split('/').at(-1)} | ${cells.join(' | ')} |`);
    }
  }
  if (results.errors.length) console.log(`\nErrors:\n${results.errors.join('\n')}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [file, ...flags] = process.argv.slice(2);
  const base = flags.includes('--base') ? flags[flags.indexOf('--base') + 1] : undefined;
  printReport(JSON.parse(readFileSync(file)), base, flags.includes('--spread'));
}
