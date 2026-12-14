# Manual check on real phones

Playwright can't reproduce Safari's own gesture handling, so run this once on a
real iPhone (Safari) and a real Android phone (Chrome).

## Setup

1. On your computer: `bun run dev -- --host` and note the LAN URL (e.g. `http://192.168.1.20:5173`).
2. On the phone (same Wi-Fi), open `<LAN URL>/debug/touch`.
   - Grid only: `/debug/touch?component=grid&start=9&end=13&dates=2027-01-04,2027-01-05,2027-01-06`
   - Day boxes only: `/debug/touch?component=days`
3. After each failed step, tap **Copy log** and paste the log to me. If iOS blocks
   the clipboard over http, the log is selected in the text box; copy it from there.

The harness renders the real components. `availability=` and `days=` show the
current selection.

## Steps (do each on both phones)

| #   | Do this                                                                                                   | Expect                                                                               |
| --- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| 1   | Tap one grid slot                                                                                         | Exactly that slot turns orange. Tap again: it clears.                                |
| 2   | Drag a finger down one column                                                                             | The whole range turns orange; the page does not scroll.                              |
| 3   | Drag diagonally across 3 days                                                                             | A filled rectangle.                                                                  |
| 4   | Start a drag on an orange slot                                                                            | The rectangle clears instead.                                                        |
| 5   | Drag, then slide off the grid and lift there                                                              | Selection stops where you left the grid; moving again later paints nothing.          |
| 6   | Swipe up/down on the **time labels** (left column)                                                        | The page scrolls; nothing is selected.                                               |
| 7   | Mid-drag, put a second finger down elsewhere, keep moving the first                                       | Only the first finger's rectangle is selected.                                       |
| 8   | Long-press a slot (~1 s), then drag                                                                       | No callout/magnifier; dragging still selects.                                        |
| 9   | Start a drag near the **left screen edge** (iPhone)                                                       | Note whether Safari's back-swipe takes over (see below).                             |
| 10  | Day boxes: drag from Su to W                                                                              | Su M T W selected.                                                                   |
| 11  | Day boxes: swipe vertically starting on a box                                                             | The page scrolls; no box toggles.                                                    |
| 12  | Day boxes: tap one box, tap it again                                                                      | On, then off.                                                                        |
| 13  | Mid-drag, pull down Notification Center / switch apps, come back                                          | Nothing keeps painting when you touch again.                                         |
| 14  | On the real site, open an event and record availability by dragging, then Save                            | Saved times match what you dragged.                                                  |
| 15  | Event with many people: Record availability, type a name, tap Continue, then drag and tap Cancel (iPhone) | The page scrolls to the grid once the keyboard is gone; the drag and Cancel respond. |

Step 9: if a drag that starts within ~20 px of the left edge is cancelled
(`pointercancel` in the log), the selection reverts. That's expected: the
browser took the gesture.
