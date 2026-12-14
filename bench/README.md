# Load and interaction benchmark

**Frozen.** The SHA-256 of every file in this directory is recorded in `docs/PERFORMANCE.md`.
Do not edit these files; if one has a real defect, add a separate v2 and run both.

```bash
node bench/run.mjs --targets before=9bf0482,after=HEAD,floor,floor-cached --rounds 10
node bench/report.mjs bench-results/<file>.json --spread
```

A target is a commit, a directory, `floor` or `floor-cached`. Commits are exported to a temporary
directory, installed and built there with the normal production build. The app code is not touched.

| file             | what it does                                                                 |
| ---------------- | ---------------------------------------------------------------------------- |
| `config.mjs`     | every constant: network, CPU, latencies, pages                               |
| `network.mjs`    | TCP shaping: round trips, bandwidth, slow start                              |
| `edge.mjs`       | one target's servers: TLS, HTTP/2, brotli, stubs                             |
| `app-server.mjs` | serves a SvelteKit build the way Vercel does                                 |
| `stubs.mjs`      | Turso, Upstash, font host and analytics, all local, with fixed latency       |
| `seed.mjs`       | fixed data: a small event (96 cells) and a heavy one (1920 cells, 30 people) |
| `floor.mjs`      | hand-written pages with no framework: the lower bound                        |
| `measure.mjs`    | what is measured and how                                                     |
| `targets.mjs`    | builds                                                                       |
| `run.mjs`        | runs all targets interleaved, writes raw JSON                                |
| `report.mjs`     | tables                                                                       |
