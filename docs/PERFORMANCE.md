# Performance

"Before" is the new interface without any of this work (`4ca780d`), "after" is `b3f32b8`.

**Nothing became 100 times faster, and on this site nothing can.** The largest real gains are 16.5 times
(first paint of a big event on a repeat visit) and 14 times (leaving edit mode). First visits are 1.3 to 2.4
times faster on a phone. Replacing the whole site with a hand-written page without any framework would
not reach 100 times in a single metric either; its best is 72 times. [Why](#why-not-100-times).

## Results

Medians of 10 rounds, all versions taking turns in the same run, no failed measurement. `main` is `ff3e196`.
"Floor" is the hand-written page, "floor, cached" the same page stored in the browser. "Most possible" is
before divided by the lower floor. Raw numbers: `bench-results/final.json`.

### Phone: 150 ms round trip, 1.6 Mbit/s, processor slowed down 4 times

| ms, median (min–max)                   | `main` | before           | after          | faster    | floor | floor, cached | most possible |
| -------------------------------------- | ------ | ---------------- | -------------- | --------- | ----- | ------------- | ------------- |
| Create page, first visit: first paint  | 1024   | 1026 (1020–1036) | 564 (564–568)  | **1.8×**  | 488   | –             | 2.1×          |
| Create page, first visit: usable       | 1333   | 1341 (1333–1348) | 912 (910–917)  | **1.5×**  | 521   | –             | 2.6×          |
| Create page, repeat visit: first paint | 532    | 540 (520–544)    | 52 (48–60)     | **10.4×** | 484   | 34            | 15.9×         |
| Create page, repeat visit: usable      | 643    | 656 (627–672)    | 122 (119–125)  | **5.4×**  | 516   | 60            | 10.9×         |
| Small event, first visit: first paint  | 1076   | 1076 (1068–1088) | 580 (580–584)  | **1.9×**  | 508   | –             | 2.1×          |
| Small event, first visit: usable       | 1254   | 1211 (1206–1217) | 931 (927–940)  | **1.3×**  | 531   | –             | 2.3×          |
| Small event, repeat visit: first paint | 580    | 580 (568–588)    | 44 (44–52)     | **13.2×** | 508   | 32            | 18.1×         |
| Small event, repeat visit: times shown | 568    | 568 (567–573)    | 494 (490–505)  | **1.2×**  | 506   | 30            | 19.1×         |
| Small event, repeat visit: usable      | 684    | 694 (668–699)    | 548 (542–552)  | **1.3×**  | 526   | 50            | 13.9×         |
| Big event, first visit: first paint    | 1228   | 1322 (1252–1392) | 712 (708–712)  | **1.9×**  | 524   | –             | 2.5×          |
| Big event, first visit: times shown    | 1364   | 1465 (1393–1534) | 738 (734–740)  | **2.0×**  | 521   | –             | 2.8×          |
| Big event, first visit: usable         | 2386   | 2434 (2403–2575) | 999 (997–1003) | **2.4×**  | 543   | –             | 4.5×          |
| Big event, repeat visit: first paint   | 696    | 726 (716–736)    | 44 (44–48)     | **16.5×** | 520   | 44            | 16.5×         |
| Big event, repeat visit: times shown   | 854    | 896 (892–901)    | 538 (534–548)  | **1.7×**  | 518   | 40            | 22.4×         |
| Big event, repeat visit: usable        | 1896   | 1949 (1933–1973) | 650 (645–656)  | **3.0×**  | 540   | 60            | 32.2×         |
| Create an event and land on it         | 450    | 466 (464–467)    | 249 (247–250)  | **1.9×**  | 199   | –             | 2.3×          |
| Start editing                          | 210    | 375 (369–380)    | 63 (62–68)     | **5.9×**  | 15.5  | –             | 24.3×         |
| Work per step of a drag                | 4.6    | 7.1 (6.7–7.6)    | 2.5 (2.3–2.6)  | **2.9×**  | 1.7   | –             | 4.3×          |
| Stop editing                           | 621    | 640 (636–659)    | 46 (45–47)     | **14.0×** | 8.8   | –             | 72.3×         |
| Name entered → grid                    | 415    | 335 (330–342)    | 37 (36–39)     | **8.9×**  | 182   | –             | see below     |
| Save → results shown                   | 860    | 910 (904–916)    | 252 (248–254)  | **3.6×**  | 183   | –             | 5.0×          |

### Desktop: no network delay, full speed

There is no distance to the server here, so these numbers show the work of the server and the browser.
A real visitor has their own round trips on top, three of them for a first visit.

| ms, median (min–max)                   | `main` | before        | after          | faster    | floor | floor, cached | most possible |
| -------------------------------------- | ------ | ------------- | -------------- | --------- | ----- | ------------- | ------------- |
| Create page, first visit: first paint  | 156    | 156 (156–160) | 24 (24–36)     | **6.5×**  | 12.0  | –             | 13.0×         |
| Create page, first visit: usable       | 187    | 191 (188–192) | 48 (48–57)     | **4.0×**  | 38    | –             | 5.0×          |
| Create page, repeat visit: first paint | 28     | 28 (28–28)    | 24 (24–32)     | **1.2×**  | 12.0  | 12.0          | 2.3×          |
| Create page, repeat visit: usable      | 58     | 60 (59–61)    | 42 (40–47)     | **1.4×**  | 38    | 37            | 1.6×          |
| Small event, first visit: first paint  | 212    | 212 (212–216) | 48 (48–52)     | **4.4×**  | 36    | –             | 5.9×          |
| Small event, first visit: usable       | 240    | 246 (244–249) | 61 (61–62)     | **4.0×**  | 49    | –             | 5.0×          |
| Small event, repeat visit: first paint | 76     | 80 (80–92)    | 16.0 (16.0–20) | **5.0×**  | 36    | 12.0          | 6.7×          |
| Small event, repeat visit: times shown | 72     | 74 (73–85)    | 42 (31–46)     | **1.8×**  | 33    | 7.0           | 10.6×         |
| Small event, repeat visit: usable      | 112    | 115 (113–117) | 44 (43–46)     | **2.6×**  | 50    | 25            | 4.6×          |
| Big event, first visit: first paint    | 340    | 360 (352–368) | 64 (64–80)     | **5.6×**  | 40    | –             | 9.0×          |
| Big event, first visit: times shown    | 359    | 382 (372–390) | 60 (58–76)     | **6.4×**  | 36    | –             | 10.6×         |
| Big event, first visit: usable         | 578    | 634 (627–642) | 84 (78–91)     | **7.5×**  | 52    | –             | 12.3×         |
| Big event, repeat visit: first paint   | 204    | 232 (232–264) | 16.0 (16.0–20) | **14.5×** | 40    | 12.0          | 19.3×         |
| Big event, repeat visit: times shown   | 212    | 244 (241–249) | 47 (44–67)     | **5.2×**  | 35    | 9.4           | 25.9×         |
| Big event, repeat visit: usable        | 457    | 510 (507–518) | 69 (66–70)     | **7.4×**  | 49    | 25            | 20.2×         |
| Create an event and land on it         | 150    | 150 (148–152) | 100 (98–101)   | **1.5×**  | 33    | –             | 4.6×          |
| Start editing                          | 79     | 115 (111–118) | 47 (40–49)     | **2.5×**  | 15.3  | –             | 7.7×          |
| Work per step of a drag                | 3.9    | 4.3 (4.0–4.7) | 4.2 (3.7–4.4)  | **1.0×**  | 2.7   | –             | 1.6×          |
| Stop editing                           | 173    | 186 (184–188) | 28 (26–30)     | **6.7×**  | 5.1   | –             | 36.5×         |
| Name entered → grid                    | 151    | 112 (102–114) | 25 (17.2–26)   | **4.5×**  | 33    | –             | see below     |
| Save → results shown                   | 268    | 282 (275–285) | 85 (78–89)     | **3.3×**  | 33    | –             | 8.7×          |

### First visit, what is sent and built (phone, before → after)

|                         | create page  | small event  | big event      |
| ----------------------- | ------------ | ------------ | -------------- |
| Bytes                   | 889 → 201 kB | 800 → 156 kB | 839 → 174 kB   |
| of which scripts        | 106 → 59 kB  | 71 → 59 kB   | 71 → 59 kB     |
| Requests                | 24 → 21      | 22 → 20      | 22 → 20        |
| DOM nodes               | 910 → 574    | 4987 → 1396  | 102496 → 22164 |
| Database trips          | 0 → 0        | 2 → 1        | 2 → 1          |
| Browser main thread, ms | 174 → 129    | 178 → 119    | 1352 → 236     |

After includes about 15 kB of scripts that the service worker fetches in the background for next time.

### Reading the tables

- "Usable" is when a click on the page first works; "times shown" is when the availability is on screen.
  On a repeat visit to an event the title and buttons come from the browser's own storage at once, and the
  availability follows from the server. It is never stored, so nobody sees old answers.
- A click in the time between the first paint and "usable" is remembered and carried out (`7478ba8`). Without
  that, the faster first paint would have made lost clicks more likely.
- "Work per step of a drag" did not change on desktop: one step costs 4 ms, well inside a 16.7 ms frame.
- "Create page, repeat visit: first paint" on desktop went from 28 to 24 ms, which is one step of the clock
  at most. Read it as unchanged.
- "Name entered → grid" has no floor of its own: the floor copies the old interface, which asked the server
  at that moment. The new one does not, so its floor is that of "Start editing".
- "Start editing" was faster on `main` (210 ms) than on the new interface before this work (375 ms), so compared
  with `main` the gain is 3.3 times, not 5.9.
- The benchmark clicks at the very moment the pointer arrives, and the browser then waits one more frame. With
  a pause of 0.15 s or more, as any person makes, "Start editing" took 23 ms on desktop (before: 107 to 111) and 35 ms
  on the phone (before: 343). That is a separate check of 7 tries each, not the frozen benchmark.

## Why not 100 times

A floor is what remains when the site itself does nothing. It has three parts:

1. **The network.** A first visit needs three round trips before the first byte: connect, encrypt, ask. At 150 ms
   each that is 450 ms, whatever the server does. The measured floor has its first byte after 459 ms. Before this
   work the create page painted after 1,026 ms, so even a first paint with zero work after the first byte
   would be 2.2 times faster.
2. **The database.** One trip, 20 ms in this setup, for anything that shows or stores answers.
3. **The browser.** It paints at most once per frame, 16.7 ms on a normal screen, and has to lay out 1,920 cells.
   "Start editing" took 375 ms; 100 times faster would be 3.8 ms, less than a quarter of a frame.

Where the remaining time goes (phone). "Network and database" is the measured first byte of the floor, or the
round trips an action needs; "browser" is the rest of the floor; "the site" is everything above the floor.

| ms                                     | after | network and database | browser | the site |
| -------------------------------------- | ----- | -------------------- | ------- | -------- |
| Create page, first visit: usable       | 912   | 459                  | 62      | 391      |
| Big event, first visit: usable         | 999   | 479                  | 64      | 456      |
| Big event, repeat visit: first paint   | 44    | 0                    | 44      | 0        |
| Big event, repeat visit: usable        | 650   | 476                  | 64      | 110      |
| Create page, repeat visit: first paint | 52    | 0                    | 34      | 18       |
| Create an event and land on it         | 249   | 170                  | 29      | 50       |
| Save → results shown                   | 252   | 170                  | 13      | 69       |
| Start editing                          | 63    | 0                    | 16      | 47       |
| Stop editing                           | 46    | 0                    | 9       | 37       |

So the site is **at** the floor for the first paint of a repeat event visit, and close to it for creating events
(1.25 times the floor). It is not at the floor in these places:

- **First visits, usable: about 390 ms above.** Nearly all of it is the 44 kB of scripts: one more round trip to ask
  for them (150 ms) and about 215 ms to receive them at 1.6 Mbit/s. What is left is mostly Svelte and SvelteKit.
  Putting the scripts into the page would save the round trip, but then every visit would download them again.
  Getting rid of them means leaving the framework.
- **Start and stop editing: 37 to 47 ms above**, because the grid is built anew. The floor only relabels cells that
  are already there, without any of the labels for screen readers, details or keyboard control.
- **Repeat event visits, times shown: 538 ms**, where the cached floor has 40. Reaching that means showing the
  answers from the last visit until the new ones arrive. That is a product decision (people could act on old answers),
  so it was not done.

## What each change gained

Every commit on top of the one before, 3 rounds on the phone profile, medians in ms unless stated. The first
commit only adds the benchmark, so its difference (at most 24 ms) is the noise. Raw: `bench-results/changes-phone.json`.

| commit               | change                                                   | gained                                                                                                   |
| -------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `d197667`            | benchmark only: the noise                                | big event usable 2463 → 2440, start editing 387 → 379                                                    |
| `101f258`            | time zone offset looked up once per column, not per slot | big event usable 2440 → 2146, start editing 379 → 230, save 919 → 728                                    |
| `13bad36`            | one database trip instead of two                         | small event usable 1198 → 1173, repeat visit 681 → 658, save 728 → 685                                   |
| `c822131`, `6d8d7db` | the same Inter font from our own domain                  | first paint 1024 → 708 (create), 1296 → 1012 (big event)                                                 |
| `2aa1dc8`            | grid as one piece of HTML, one shared details box        | big event usable 2054 → 1173, start editing 231 → 66, stop 487 → 48, save 690 → 255, drag step 6.7 → 2.5 |
| `71a2ec3`            | components imported one by one                           | usable 1340 → 1306 (create), 1173 → 1106 (big event)                                                     |
| `7adf449`            | no tailwind-merge                                        | nothing by itself; it lets `dcfa44b` drop the library from the create page                               |
| `f531342`            | icons as plain paths                                     | usable 1307 → 1297 (create), 1098 → 1079 (big event)                                                     |
| `dcfa44b`            | own calendar, lists, slider and form code                | create page usable 1297 → 1002, scripts 98 → 47 kB                                                       |
| `7b547ed`            | styles inside the page                                   | first paint 704 → 568 (create), 764 → 716 (big event)                                                    |
| `828a45c`            | smaller font files                                       | 551 → 182 kB on the create page; no metric here got faster                                               |
| `c2decb5`            | shared code in one file                                  | usable 936 → 916 (create), 1033 → 1012 (big event)                                                       |
| `a90de68`            | service worker                                           | repeat visits: first paint 512 → 48 (create), 564 → 44 (big event); usable 604 → 132                     |
| `51c1ada`            | the answer to "create" brings the next page's data       | create an event 433 → 281                                                                                |
| `b3f32b8`            | no reading back what was just written                    | create an event 273 → 250, desktop 116 → 100 (8 rounds, `create-trip.json`)                              |
| `0d5b1c7`            | lets Vercel's CDN keep the create page                   | cannot be measured here, see below                                                                       |
| `7478ba8`            | keeps clicks made too early                              | not for speed; no metric got slower                                                                      |

`bench-results/ablation.json` has the finished site with and without the service worker (5 rounds). On desktop it
lowers the first paint of a repeat event visit from 48 to 16 ms and slows nothing down.

### Tried and left out

- Loading the event page's code ahead of time (`e60a3a8`): creating an event 432 → 433 ms. Reverted in `b3ef9a1`.
- Fetching the analytics script after the page has loaded (`156a664`): no metric moved beyond its spread. Reverted
  in `26154fe`. The script loads as it always did.
- On the old interface: `content-visibility` on the days (a day stayed blank for about two frames after a jump), drawing
  off-screen days later (start editing became slower), preloading the font (no gain).

## Unnecessary redraws

Every interaction was recorded on an event with 21 days, 2,016 cells and 20 people, and on the create page: what changed
in the page, what the browser laid out and painted. 47 steps on desktop Chromium.

Nothing is redrawn while idle, while scrolling, when moving inside one cell (also during a drag), when moving outside the
grid or when switching tabs. A drag step, an arrow key and Space change only the cells concerned. Two steps did too much
(fixed in the commit that adds this section's test, `e2e/redraws.spec.ts`):

| step          | before                                 | after                      |
| ------------- | -------------------------------------- | -------------------------- |
| Save          | grid built twice, 4,035 elements added | built once, 2,019 elements |
| Start editing | grid drawn, then 1,210 cells corrected | drawn right the first time |

The second drawing after a save came from refetching the page data: the same answers in a new array.

This gains no waiting time: the benchmark shows the same numbers before and after (`bench-results/redraws.json`),
because the second drawing came after the moment it measures. It saves work, so battery and a possible stutter.

Left as they are: switching between viewing and editing builds the grid again, because its cells are different elements
then, and typing in the time zone list renumbers the options that remain (60 small changes).

## Method

The benchmark (`bench/`, `bench-v2/`) exports a commit, builds it for production and serves it from this machine
over HTTP/2, TLS and brotli. Turso and Upstash are stand-ins that answer after 20 ms, the font host and the analytics
server are stand-ins too. Nothing contacts the real database, Upstash or the live site. The network is shaped at the TCP
level (round trips, slow start, bandwidth), and the pages run in real Chromium. All versions take turns within each round,
and who goes first rotates. Each commit is measured with the pages `/`, a small event (96 slots, 4 people) and a big one
(1,920 slots, 30 people).

Environment: Apple M5 (10 cores, 24 GB), macOS (Darwin 27), Node 20.20.0, Chromium 160.

### Version 1 on the final code

Version 1 was also run on the old interface, before and after, 3 rounds on the phone profile
(`bench-results/final-v1.json`):

| ms, median                             | old interface | before     | after      |
| -------------------------------------- | ------------- | ---------- | ---------- |
| Create page, first visit: usable       | 1331          | 1342       | 913        |
| Create page, repeat visit: first paint | 528           | 544        | 60         |
| Big event, first visit: usable         | 2449          | 2448       | 997        |
| Big event, repeat visit: first paint   | 740           | 724        | 44         |
| Big event, repeat visit: usable        | 1960          | 1962       | 651        |
| Create an event and land on it         | 466           | 466        | 249        |
| Start editing                          | 380           | cannot run | cannot run |
| Stop editing                           | 643           | cannot run | cannot run |

It agrees with version 2 on everything both can measure. Its editing steps time out on the new interface, before and
after this work alike (see "Version 2" below).

## Checks

- Unit tests: 74 of 74. Playwright (Chromium, Firefox, WebKit, Pixel, iPhone): 471 passed, 179 skipped, ten full runs in
  a row (six of them just before the last two small changes). The skips are the suite's own, plus one new test on
  Firefox, where Playwright's offline mode does not reach a service worker.
- No existing test file was changed. New: `service-worker`, `create-event` and `early-click`.
- The test server now waits for a locked database file (`16adbb8`). Only the local test database can be locked like that.
- Two tests failed once each in an earlier full run. "Availability recorded in one zone…" clicked before the page was
  ready; `7478ba8` fixes that in the site. "Dragging to the bottom edge…" was not explained. It has passed in all ten
  full runs and about 100 separate tries since.
- "A failed save says so…" failed 1 time in 12 under heavy load, because the test takes "Saving…" for
  saved and reads the database too early. The test was left as it is.
- 96 screenshots before and after (desktop and phone; lists, errors, details, editing): all the same size, at most
  343 pixels differ in one, all at the edges of icons, letters and dotted lines.

## Only a real deployment can confirm

- **The CDN header on `/`.** According to [Vercel's documentation](https://vercel.com/docs/caching/cache-control-headers) its CDN keeps
  a response with `s-maxage`, and a new deployment clears it. The gain is not measured and not in any number above.
- Cold starts, HTTP/3, the real distance between Vercel and Turso, real phones and real third-party servers.
- The service worker after a real second deployment. It is tested locally that an outdated start of a page is thrown away.

## Frozen benchmark

Committed alone as `8069f5d0341d1cd5477f5ea89019c3bf64ecea42`, before any optimization. SHA-256 of every file:

```
685473f950ae86a188a1cd8c679e545fd0e2472e49f7372e4a40dd30c300bcb1  bench/README.md
cc2edd64e6ae89f745b202b3fcf1636b147682092686655df98982c5501df835  bench/app-server.mjs
c2f05f59d8afe59ebc4ae47bd446e20b78a4973bf277b2b5ef97731aad690774  bench/config.mjs
e5a78a00ef833ebd1abff88620527d462e58957182e04674fab2e819f1fc8099  bench/edge.mjs
0d748beb9507e3a6f0bbad72cad92c5b3d488077842a04492ab72a0fcae2e5c3  bench/floor.mjs
44de3705e8af4eefe6e23bf48b19ac59a2a2c98fa51e8fb66ec5858c6e64b8e6  bench/measure.mjs
210188824ea61f9ce5c8dff3764414cffec5604eef41f40a244036d5a1cf3adc  bench/network.mjs
71618e16f65b1e49374db4e8287e8f325d3b8ecb1a210808162d08f43fa049ca  bench/report.mjs
c0f682ce1d42716ce00b5ef0b248b7e3f281c100176afcc4ab6af939fddc3ba4  bench/run.mjs
9218c8dfcfef7a7b2ac2d74ad12f1f46b109c57b591ba6062de315cc62217219  bench/seed.mjs
6c897e26f939473c9a22702804728a0f12787000cb6ba323205186809bfb352d  bench/stubs.mjs
483009e80759cf86ca022d3e66e2217e2daf5c2c57d81a11731a8110542b4250  bench/targets.mjs
```

Check: `shasum -a 256 bench/*`, or `git diff 8069f5d HEAD -- bench` (must be empty).

## Version 2, for the new interface

The site's interface changed while this work was going on (4ca780d), so that is now the version to
compare with. `bench/` stays frozen and unchanged; its commit here is a copy of 8069f5d with the same
hashes. Its page loads and "create an event" work on the new interface, its editing steps do not: Escape
now asks before discarding picked times, and a person is created when they save, not when they enter
their name. `bench-v2/` (see its README) replaces only those steps. Committed alone as
`e93f752f10131f96cbf045f234960e62e1b844a0`, before any optimization on top of the new interface:

```
1de1f544f89bb9086649a857edccc36bf6a875714c6accc8ecc05ff5d9ab7909  bench-v2/README.md
c9a99c765c7e13f6e1deca544197944715fef6f66c889ad3e4b150cb552cbf59  bench-v2/interactions.mjs
0886d178ccfb91a6f82702c46e3078dabc2b09e28d4d8f59fc49af300240915b  bench-v2/run.mjs
```

On the old interface both versions agree (phone, medians, before any optimization): start editing 381 / 376 ms, stop
editing 634 / 632 ms, name form to grid 574 / 575 ms. Raw: `bench-results/v2-validation.json`.
