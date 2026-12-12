# Mobile drag, stuck selection, and wrong calendar dates: root causes and fixes

Branch `fix/mobile-drag-timezones`. Each bug has its own pair of commits: the
failing tests first, then the fix. Raw test output is in `docs/evidence/`.

| Bug                    | Tests (red on original) | Fix       |
| ---------------------- | ----------------------- | --------- |
| 1 Can't drag on phones | `982b4ce`               | `28208ab` |
| 2 Selection gets stuck | `ec04690`               | `51b7549` |
| 3 Wrong dates/times    | `b8f7bf2`               | `3b945a3` |

"Original" in the evidence files means the code just before each fix, with only
test files and `data-*` test hooks added. The extraction in `ca5e36f` moved the
code unchanged.

## Bug 1: on phones you can't drag, you have to tap each box

**Root causes**

- **Day boxes (create page, `DaySelector`).** `ontouchstart` starts and immediately stops the drag, and nothing listens to `touchmove`. One finger toggles one box. The boxes also had no `touch-action`, so the browser treats the finger as a scroll and sends `pointercancel`. A vertical scroll that starts on a box toggles it. A `touching` flag that never resets made the mouse dead after any touch (touchscreen laptops).
- **Event grid (`DayTimeRange`).** Dragging did work in Chromium. Tapping did not. Svelte 5 registers `ontouchstart`/`ontouchmove` as **passive**, so their `preventDefault()` is ignored (Chrome logs "Unable to preventDefault inside passive event listener"). The browser then sends compat `mousedown`/`mouseup` after the tap, and the separate mouse handler toggles the slot back. A second finger re-anchored the drag.
- **Leads ruled out.** `AvailabilitySelector` and `DateRangePicker` are not used by any route (dead exports from `$lib`). `elementFromPoint` does find the cell. `touch-none` only while recording is fine.

**Evidence.** CDP touch on the Pixel profile, original code: a drag Su→W gives `Su`. A grid tap leaves `00000000`. The event log shows `mousedown` re-toggling the slot after `touchend`. The second-finger and scroll-on-a-box tests fail. (`bug1-*-original.txt`: 6/11 component tests and 6 E2E tests fail.)

**Fix.** One pointer-events path (`src/lib/selection/pointerDrag.ts`):

- `pointerdown` on the surface, with `preventDefault()`, which suppresses the compat mouse events.
- `pointermove`/`up`/`cancel` on `window`, with the cell found by `elementFromPoint`.
- Non-primary pointers are ignored.
- `touch-action: none` only on the slot cells, so the time labels still scroll. Day boxes use `pan-y`: a horizontal drag selects, a vertical swipe scrolls and cancels.

## Bug 2: boxes stay stuck in selecting mode

**Root causes.** The lead was that the drag only ends on the component's own wrapper. That's **ruled out**: the listeners were on `window`, and release-outside plus `touchcancel` already worked (kept as guard tests). A drag stays armed, and keeps painting as the mouse moves with no button held, when its end event never arrives:

- **Right-click** started a drag. On macOS/Linux the context menu swallows the `mouseup`.
- **Window blur** mid-drag (alt-tab, notification): the `mouseup` happens in another app.
- **`mouseup` lost** outside the window.
- **Leaving recording mode** mid-drag (Escape, Cancel): the drag stays armed with a stale snapshot for the next recording.

**Evidence.** `bug2-*-original.txt`: 6/8 component tests fail, and 9 E2E tests fail on Chromium, Firefox and WebKit.

**Fix.** Main button only. A mouse `pointermove` with `buttons === 0` ends the drag. So do `blur` and the tab being hidden. Turning off `recording` discards the drag. `pointercancel` reverts to the state before the drag.

## Bug 3: the calendar is wrong on some dates

**Root causes** (all confirmed, checked against the Temporal polyfill rather than date-fns-tz):

- **Offset taken for today.** It wasn't taken for the event's dates, so dates on the other side of a DST change are off by an hour.
- **Whole hours only.** `parseInt(format(…, 'H'))` drops minutes. Kolkata (+5:30), St John's (−3:30) and Kathmandu (+5:45) were 30–45 min off.
- **Hour subtraction wraps.** Chicago→Auckland is +19 h but came out as −5 h, so the **date** is wrong (Jan 4 instead of Jan 5). _This lead was missing from the list._
- **Day shift looks only at the start hour.** Slots after the viewer's midnight are labelled with the previous date.
- **`new Date('YYYY-MM-DD')` + `setDate` + `toISOString`.** Only **partly** right as a lead: it's off by a day only across the viewer's own DST change (counterexample found by fast-check: Chicago, 2028‑03‑12, +1 day). It isn't wrong in general.
- **Create-page calendar.** It disabled dates using the browser's "today", not the event zone's.

**Evidence.** `bug3-*-original.txt`: 17/28 unit tests fail, plus 69 E2E cases across 5 browser time zones × 6 frozen-clock scenarios × 3 engines. The cases that pass are the expected controls (viewer in the event's zone, or a whole-hour difference with no DST).

**Fix** (`src/lib/time/eventGrid.ts`):

- Slot _(d, t)_ is the wall time _start + 15 min·t_ on event date _d_ in the **event's** zone. That is exactly what the stored availability string already indexes, so **no data migration**.
- Each slot is converted to a UTC instant and formatted in the viewer's zone with `Intl`. Nothing reads the process zone; a property test runs under random process zones.
- If the viewer/event offset changes inside the grid (the dates span DST), one set of row labels can't be right for every column. The grid then shows the event's own times and says so.
- The calendar uses `today(eventTimeZone)` and updates when the zone changes.

## Existing events (read-only)

`npx tsx scripts/compare-event-dates.ts` reads the events inside a libsql `read` transaction. It renders each one with the old and new math for 11 viewer zones (plus the event's own zone) and writes the report to `scripts/.out/` (gitignored, because it holds event names).

- **284 events.** All 284 change for at least one of the 11 viewer zones. Most of that is the 30-minute correction for Kolkata and St John's viewers.
- **74 are still relevant** (future dates or weekly). Changed per viewer zone: New York 15, Chicago 23, Los Angeles 26, UTC 50, London 50, Berlin 51, Kolkata 68, Tokyo 68, Sydney 68, St John's 69, Auckland 70.
- **36 viewer/event pairs now fall back to the event's zone** because the dates span a DST change.
- **0 mismatches.** All 583,748 new slot labels match the Temporal answer key.
- **Stored availability strings are unchanged.**
- **Data issues found.** Two events have `end_time` 25 and 250. Two have windows that wrap past midnight, and for those even same-zone viewers now see the correct next-day date after midnight.

## Also changed

- Keyboard access for the grid: roving tabindex, arrows move, Space/Enter toggle, `role=checkbox` + `aria-label`. Day boxes toggle with Enter/Space.
- `/debug/touch` harness. It only runs under `vite dev` or with `PUBLIC_DEBUG_ROUTES=1`, and has no database access.
- E2E runs against a throwaway SQLite file. `vite --mode e2e` swaps in the Node libsql client, and `DISABLE_RATE_LIMIT=1` skips Upstash.
- CI: `.github/workflows/test.yml`.
- The "Shown in your time zone" note moved into the grid component, so it can name the zone actually shown.

## Round 2: bugs found by testing the components together

`e2e/interactions.spec.ts` drives the real pages (create, open, record, save) on desktop Chromium, Firefox and WebKit, plus the Pixel and iPhone profiles. Every bug below had a failing test first: see `evidence/round2-e2e-original.txt`.

**Losing people's input**

- **Selections vanished.** Adding your name makes the page refetch its data. If that was slow, the refetch overwrote what you had just selected. The grid now loads a person's saved slots only when editing starts.
- **Failed saves were silent.** Offline, rate-limited or server errors showed nothing. The page now says "Not saved", keeps the selection, and lets you retry.
- **Today could not be picked in the evening.** Once it is past midnight UTC (6 PM in Chicago in winter), the server's HTML marked today as past. Svelte keeps such attributes when it takes the HTML over, and the calendar ignored clicks on that day.

**Phones**

- A drag that drifted into the next 3-day block changed the selection in the first one.
- Slots below the screen could not be reached in one drag. Holding near the top or bottom edge now scrolls.
- Diagonal drags on the time slider were taken over by page scrolling (Melt sets an inline `touch-action: pan-y`).
- Long event names made the page wider than the screen, and so did the server's HTML before JavaScript loaded.

**Controls**

- Buttons acted on `mouseup`, so Enter and Space did nothing and right-click triggered them.
- The date type dropdown trapped Tab and ignored Space.
- The optional password was shown in plain text. A password typed with a trailing space could not log in again.
- Submitting with no dates or days showed no error.

**Server**

- Before JavaScript loaded, the page called UTC "your time zone". It now uses the zone Vercel detects for the visitor, or else the event's own.
- It accepted hours like 25 and 250, unknown time zones (which made the event page return a 500), impossible dates, and availability that does not match the event. `src/lib/schemas.ts` now rejects these.

## Not verified without a real device

- **iOS Safari gesture handling.** Not tested on a real device: `touch-action: none` on the cells, whether compat mouse events follow a tap, long-press callout, and the edge back-swipe. The `iphone` project uses a real tap, but its drags are **synthetic events (weaker evidence)**, and Playwright's WebKit isn't iOS. See `DEVICE-CHECKLIST.md`.
- **Android.** Chrome via CDP is close to a phone but not identical; thresholds and palm rejection differ.
- **Which "stuck" scenario users actually hit.** All plausible ones are fixed. The blur E2E uses a synthetic `blur`.

## Follow-ups (not done)

- Decide whether DST-spanning events should show per-column times instead of the event-zone fallback.
- Two old events still have `end_time` 25 and 250. New ones can't be created; the old rows were left alone.
- Logging back in uses the browser's `prompt()`, which shows the password as it is typed.
