// READ-ONLY report: which existing events display different dates/times with
// the bug 3 fix, for a set of viewer time zones.
//
//   npx tsx scripts/compare-event-dates.ts [outDir]
//
// Reads TURSO_DB_URL / TURSO_DB_AUTH_TOKEN from .env (never printed). All
// queries run inside a libsql "read" transaction, which the server rejects
// any write in. Output (export + report) goes to outDir (default
// scripts/.out, gitignored) because it contains event names.
import 'dotenv/config';
import { createClient } from '@libsql/client';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as legacy from './legacy/eventGrid.legacy';
import { buildEventGrid, slotLabel, type Timeline } from '../src/lib/time/eventGrid';
import { nextOccurrence, oracleSlot } from '../src/lib/test/temporalOracle';

const DAY_NAMES: Record<string, string> = {
  Su: 'Sunday',
  M: 'Monday',
  T: 'Tuesday',
  W: 'Wednesday',
  Th: 'Thursday',
  F: 'Friday',
  Sa: 'Saturday'
};
const VIEWERS = [
  'America/Chicago',
  'UTC',
  'Pacific/Auckland',
  'Asia/Kolkata',
  'America/St_Johns',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Tokyo',
  'Australia/Sydney'
];

const outDir = process.argv[2] ?? 'scripts/.out';
const now = new Date();

interface EventRow {
  id: string;
  name: string;
  date_type: 'dates' | 'days';
  time_zone: string;
  start_time: number;
  end_time: number;
  dates: string | null;
  days: string | null;
  created_at: number;
}

async function exportEvents(): Promise<EventRow[]> {
  const url = process.env.TURSO_DB_URL;
  if (!url) throw new Error('TURSO_DB_URL is not set (expected in .env)');
  const client = createClient({ url, authToken: process.env.TURSO_DB_AUTH_TOKEN });
  const tx = await client.transaction('read');
  try {
    const rs = await tx.execute(
      'SELECT id, name, date_type, time_zone, start_time, end_time, dates, days, created_at FROM events ORDER BY created_at'
    );
    return rs.rows.map((r) => ({ ...r }) as unknown as EventRow);
  } finally {
    await tx.rollback();
    client.close();
  }
}

function legacyLabels(e: EventRow, timeline: Timeline, viewer: string) {
  const prev = process.env.TZ;
  process.env.TZ = viewer; // the legacy code reads the process zone, like the browser did
  try {
    const g = legacy.buildEventGrid({
      startTime: e.start_time,
      endTime: e.end_time,
      timeline: timeline as legacy.Timeline,
      eventTimeZone: e.time_zone,
      viewerTimeZone: viewer,
      now
    });
    return {
      columns: g.columns,
      slots: g.columns.map((_, d) =>
        g.timeSlots.map((_, t) => legacy.slotLabel(g, d, t, DAY_NAMES))
      ),
      displayTz: viewer
    };
  } finally {
    process.env.TZ = prev;
  }
}

function newLabels(e: EventRow, timeline: Timeline, viewer: string) {
  const g = buildEventGrid({
    startTime: e.start_time,
    endTime: e.end_time,
    timeline,
    eventTimeZone: e.time_zone,
    viewerTimeZone: viewer,
    now
  });
  return {
    columns: g.columns,
    slots: g.columns.map((_, d) => g.timeSlots.map((_, t) => slotLabel(g, d, t, DAY_NAMES))),
    displayTz: g.displayTimeZone
  };
}

function classify(
  e: EventRow,
  viewer: string,
  oldL: ReturnType<typeof legacyLabels>,
  newL: ReturnType<typeof newLabels>
) {
  const reasons = new Set<string>();
  if (newL.displayTz !== viewer)
    reasons.add('dates span a DST change: now shown in the event zone');
  let changed = 0;
  let total = 0;
  let firstDiff = '';
  oldL.slots.forEach((col, d) =>
    col.forEach((label, t) => {
      total++;
      const n = newL.slots[d]?.[t];
      if (label !== n) {
        changed++;
        if (!firstDiff) firstDiff = `"${label}" -> "${n}"`;
        const [oDate, oTime] = [
          label.split(' ').slice(0, -2).join(' '),
          label.split(' ').slice(-2).join(' ')
        ];
        const [nDate, nTime] = [
          n.split(' ').slice(0, -2).join(' '),
          n.split(' ').slice(-2).join(' ')
        ];
        if (oDate !== nDate) reasons.add('date/day changes');
        if (oTime !== nTime) reasons.add('time changes');
      }
    })
  );
  return { changed, total, firstDiff, reasons: [...reasons] };
}

const events = await exportEvents();
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'events-export.json'), JSON.stringify(events, null, 2));

const lines: string[] = [];
const summary = {
  events: events.length,
  affected: 0,
  byViewer: {} as Record<string, number>,
  invalidTz: 0,
  // every new label checked against the Temporal answer key
  oracleChecked: 0,
  oracleMismatches: 0
};
const oracleFailures: string[] = [];
const affectedRows: string[] = [];

for (const e of events) {
  const timeline: Timeline =
    e.date_type === 'days'
      ? { type: 'days', days: JSON.parse(e.days ?? '[]') }
      : { type: 'dates', dates: JSON.parse(e.dates ?? '[]') };
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: e.time_zone });
  } catch {
    summary.invalidTz++;
    lines.push(`- ${e.id}: invalid time zone "${e.time_zone}", skipped`);
    continue;
  }
  const perViewer: string[] = [];
  for (const viewer of [...new Set([e.time_zone, ...VIEWERS])]) {
    const oldL = legacyLabels(e, timeline, viewer);
    const newL = newLabels(e, timeline, viewer);
    const c = classify(e, viewer, oldL, newL);
    const eventDates =
      timeline.type === 'dates'
        ? timeline.dates
        : timeline.days.map((d) => nextOccurrence(d, now.getTime(), e.time_zone));
    newL.slots.forEach((col, d) =>
      col.forEach((label, t) => {
        const o = oracleSlot(eventDates[d], e.start_time, t, e.time_zone, newL.displayTz);
        if (!o) return; // wall time skipped/repeated by DST in the event zone
        summary.oracleChecked++;
        const want = timeline.type === 'dates' ? o.dateLabel : o.dayLabel;
        if (label !== want) {
          summary.oracleMismatches++;
          if (oracleFailures.length < 50)
            oracleFailures.push(`- ${e.id} viewer ${viewer} [${d},${t}]: "${label}" != "${want}"`);
        }
      })
    );
    if (c.changed || newL.displayTz !== viewer) {
      summary.byViewer[viewer] = (summary.byViewer[viewer] ?? 0) + 1;
      perViewer.push(
        `    - viewer ${viewer}: ${c.changed}/${c.total} slots differ (${c.reasons.join('; ')}); e.g. ${c.firstDiff}`
      );
    }
  }
  if (perViewer.length) {
    summary.affected++;
    affectedRows.push(
      `- **${e.id}** "${e.name}" (${e.time_zone}, ${e.start_time}-${e.end_time}h, ${e.date_type}: ${e.date_type === 'days' ? e.days : e.dates})\n` +
        perViewer.join('\n')
    );
  }
}

const report = [
  `# Event display changes: legacy vs fixed grid math`,
  ``,
  `Generated ${now.toISOString()} ("today" for the legacy offset). ${summary.events} events read (read-only transaction).`,
  `Viewer zones checked: ${VIEWERS.join(', ')} (plus each event's own zone).`,
  ``,
  `- events whose display changes for at least one viewer zone: **${summary.affected}**`,
  `- events with an invalid stored time zone: ${summary.invalidTz}`,
  `- affected events per viewer zone: ${
    Object.entries(summary.byViewer)
      .map(([k, v]) => `${k} ${v}`)
      .join(', ') || 'none'
  }`,
  ``,
  `Stored availability strings are NOT changed: they index the event's own grid, which is the same before and after.`,
  ``,
  `## Affected events`,
  ...affectedRows,
  ...(lines.length ? ['', '## Skipped', ...lines] : []),
  '',
  `## New labels vs Temporal answer key`,
  `${summary.oracleChecked} slot labels checked, ${summary.oracleMismatches} mismatches.`,
  ...oracleFailures
].join('\n');

writeFileSync(join(outDir, 'event-date-report.md'), report);
// stdout: counts only (no names, no credentials)
console.log(JSON.stringify(summary, null, 2));
console.log(`full report: ${join(outDir, 'event-date-report.md')}`);
