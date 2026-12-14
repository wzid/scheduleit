// Fixed seed data in a throwaway SQLite file. Same rows for every target and run.
import Database from 'libsql';
import { rmSync } from 'node:fs';

/** mulberry32: deterministic, so the data never changes between runs. */
function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function availability(random, days, slots) {
  return Array.from({ length: days }, () => {
    const row = Array(slots).fill('0');
    // two blocks a day, like a person dragging out when they are free
    for (let b = 0; b < 2; b++) {
      const from = Math.floor(random() * slots);
      const length = Math.floor(random() * (slots / 3));
      for (let t = from; t < Math.min(slots, from + length); t++) row[t] = '1';
    }
    return row.join('');
  }).join(',');
}

const NAMES =
  'Ana Ben Chloe Dev Emma Farid Grace Hugo Ines Jonas Kira Liam Maya Nico Olga Pablo Quinn Rosa Sam Tara Umar Vera Will Xena Yusuf Zoe Alex Bea Carl Dina'.split(
    ' '
  );

const dates = (year, month, first, n) =>
  Array.from({ length: n }, (_, i) =>
    new Date(Date.UTC(year, month - 1, first + i)).toISOString().slice(0, 10)
  );

const SEED = [
  {
    id: 'bench-small',
    name: 'Team lunch',
    tz: 'America/Chicago',
    start: 9,
    end: 17,
    dates: dates(2027, 4, 5, 3),
    people: 4
  },
  {
    id: 'bench-heavy',
    name: 'Quarterly planning week',
    tz: 'America/New_York', // the viewer is in Chicago, so times are converted
    start: 0,
    end: 24,
    dates: dates(2027, 4, 5, 20), // 20 is the most the create form allows
    people: 30
  }
];

export function openSeeded(file) {
  for (const suffix of ['', '-wal', '-shm']) rmSync(file + suffix, { force: true });
  const db = new Database(file);
  db.exec(`
    CREATE TABLE events (
      id text PRIMARY KEY NOT NULL, name text NOT NULL, date_type text NOT NULL,
      time_zone text NOT NULL, start_time integer NOT NULL, end_time integer NOT NULL,
      dates text, days text, created_at integer DEFAULT (cast (unixepoch() as int)) NOT NULL
    );
    CREATE TABLE users (
      id text PRIMARY KEY NOT NULL, event_id text NOT NULL REFERENCES events(id),
      name text NOT NULL, password text, availability text,
      created_at integer DEFAULT (cast (unixepoch() as int)) NOT NULL
    );
  `);
  reset(db);
  return db;
}

/** Back to exactly the seed rows. Called before every visit. */
export function reset(db) {
  const random = rng(20270405);
  db.exec('DELETE FROM users; DELETE FROM events;');
  const event = db.prepare(
    `INSERT INTO events (id, name, date_type, time_zone, start_time, end_time, dates, days, created_at)
     VALUES (?, ?, 'dates', ?, ?, ?, ?, '[]', 1800000000)`
  );
  const user = db.prepare(
    `INSERT INTO users (id, event_id, name, availability, created_at) VALUES (?, ?, ?, ?, 1800000000)`
  );
  for (const e of SEED) {
    event.run(e.id, e.name, e.tz, e.start, e.end, JSON.stringify(e.dates));
    for (let i = 0; i < e.people; i++) {
      user.run(
        `${e.id}-u${i}`,
        e.id,
        NAMES[i],
        availability(random, e.dates.length, (e.end - e.start) * 4)
      );
    }
  }
}
