// Editing the heavy event. The same steps as `interactions` in bench/measure.mjs, for a site that may
// ask before it throws away picked times, and that may create a new person when their times are
// saved instead of when their name is entered. Works on both kinds of version.
//
// The helpers are copies: bench/measure.mjs does not export them.
import {
  EDIT_CELL,
  HOSTS,
  PAGES,
  QUIET_MS,
  SETTLE_TIMEOUT_MS,
  VIEW_CELL
} from '../bench/config.mjs';
import { openContext } from '../bench/measure.mjs';

const origin = `https://${HOSTS.app}`;

// --- in the page ------------------------------------------------------------------------------

/** What `settle` looks at. */
function observeLongTasks() {
  const longTasks = [];
  window.__bench = { longTasks };
  new PerformanceObserver((list) =>
    list.getEntries().forEach((e) => longTasks.push([e.startTime, e.duration]))
  ).observe({ type: 'longtask', buffered: true });
}

/** The floor pages of bench/ cannot save. This is the least that can: one request, then the view. */
function addFloorSaveButton() {
  const button = document.createElement('button');
  button.textContent = 'Save';
  button.onclick = () => fetch('/add', { method: 'POST' }).then(() => window.view());
  document.querySelector('h1').after(button);
}

/** Time from an input event to the first frame painted after `selector` matches `count` elements. */
function armTimer({ event, selector, count, path }) {
  window.__timed = new Promise((resolve, reject) => {
    setTimeout(() => reject(new Error(`timed out waiting for ${selector}`)), 30_000);
    let start = null;
    window.addEventListener(event, (e) => (start ??= e.timeStamp), { capture: true, once: true });
    const channel = new MessageChannel();
    channel.port1.onmessage = () => resolve(performance.now() - start);
    const check = () => {
      const there =
        start !== null &&
        (!path || location.pathname.startsWith(path)) &&
        document.querySelectorAll(selector).length >= count;
      if (there) channel.port2.postMessage(0);
      else requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
  });
}

// --- driving the browser ----------------------------------------------------------------------

async function newPage(context, profile) {
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  if (profile.cpuSlowdown > 1) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpuSlowdown });
  }
  return { page, cdp };
}

async function settle(page, edge) {
  const deadline = Date.now() + SETTLE_TIMEOUT_MS;
  for (;;) {
    const network = await edge.send('quiet');
    const calm = await page.evaluate(() => {
      const last = window.__bench?.longTasks.at(-1);
      return document.readyState === 'complete'
        ? performance.now() - (last ? last[0] + last[1] : 0)
        : 0;
    });
    if (network.inFlight === 0 && network.quietFor > QUIET_MS && calm > QUIET_MS) return;
    if (Date.now() > deadline) throw new Error('page never settled');
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

const metricsOf = async (cdp) =>
  Object.fromEntries(
    (await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value])
  );

/** Editing on the heavy event: start, drag, stop, add a new person and save their times. */
export async function interactions(browser, edge, profile, target) {
  const { cells, path } = PAGES.heavy;
  const context = await openContext(browser, profile);
  try {
    await edge.send('begin', {});
    const { page, cdp } = await newPage(context, profile);
    await page.addInitScript(observeLongTasks);
    await page.goto(origin + path, { waitUntil: 'commit' });
    await settle(page, edge);

    if (target.floor) await page.evaluate(addFloorSaveButton);

    // edit an existing person's availability: no network, all rendering
    await page.evaluate(armTimer, { event: 'mouseup', selector: EDIT_CELL, count: cells });
    await page.locator('ul li button').first().click();
    const startEditing = await page.evaluate(() => window.__timed);
    await settle(page, edge);

    // drag a 3 x 40 rectangle, one step per row
    const box = await page.evaluate((selector) => {
      const first = document.querySelector(selector);
      window.scrollBy(0, first.getBoundingClientRect().top - 120);
      const { x, y, width, height } = first.getBoundingClientRect();
      return { x: x + width / 2, y: y + height / 2, width: width + 1 };
    }, EDIT_CELL);
    const steps = 40;
    const at = (i) => [box.x + (2 * box.width * i) / steps, box.y + (390 * i) / steps];
    // the drag must leave the whole rectangle in one state; anything else is an error
    const uniform = () =>
      page.evaluate(({ x, y, width }) => {
        const colors = new Set();
        for (let column = 0; column < 3; column++) {
          for (let row = 0; row < 40; row++) {
            const cell = document.elementFromPoint(x + column * width, y + row * 10);
            colors.add(getComputedStyle(cell).backgroundColor);
          }
        }
        return colors.size === 1;
      }, box);
    await page.mouse.move(...at(0));
    await page.evaluate(() => {
      window.__moves = [];
      const channel = new MessageChannel();
      let start = 0;
      channel.port1.onmessage = () => {
        window.__moves.push(performance.now() - start);
        window.__movePainted?.();
      };
      window.addEventListener(
        'pointermove', // not mousemove: the app suppresses the compat mouse events of a drag
        (e) => {
          start = e.timeStamp;
          requestAnimationFrame(() => channel.port2.postMessage(0));
        },
        { capture: true }
      );
    });
    await page.waitForTimeout(200);
    const before = await metricsOf(cdp);
    await page.mouse.down();
    for (let i = 1; i <= steps; i++) {
      // one move per painted frame, as a real drag is delivered
      await page.mouse.move(...at(i));
      await page.evaluate(
        (n) =>
          window.__moves.length >= n ||
          new Promise((resolve, reject) => {
            window.__movePainted = resolve;
            setTimeout(() => reject(new Error('a drag step was never painted')), 10_000);
          }),
        i
      );
    }
    const after = await metricsOf(cdp);
    await page.mouse.up();
    if (!(await uniform())) throw new Error('the drag did not select the rectangle');
    const moves = (await page.evaluate(() => window.__moves)).sort((a, b) => a - b);

    // back to viewing. If the page asks whether to discard the picked times, the clock starts at
    // the click that says yes: the question itself is not waiting for the computer
    await page.evaluate(armTimer, { event: 'keydown', selector: VIEW_CELL, count: cells });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    const discard = page.getByRole('button', { name: 'Discard', exact: true });
    if (await discard.isVisible()) {
      await page.evaluate(armTimer, { event: 'mouseup', selector: VIEW_CELL, count: cells });
      await discard.click();
    }
    const stopEditing = await page.evaluate(() => window.__timed);
    await settle(page, edge);

    // a new person: name form to editable grid, then pick a time and save it
    await page.getByRole('button', { name: 'Record availability' }).click();
    await page.getByPlaceholder('Your name').fill('Newcomer');
    await page.waitForTimeout(600); // the form slides in
    await page.evaluate(armTimer, { event: 'mouseup', selector: EDIT_CELL, count: cells });
    await page.locator('form:has([placeholder="Your name"]) button[type=submit]').click();
    const nameToGrid = await page.evaluate(() => window.__timed);
    await settle(page, edge);
    await page.waitForTimeout(600); // the grid may scroll into view
    await page.locator(EDIT_CELL).first().click();
    await page.evaluate(armTimer, { event: 'mouseup', selector: VIEW_CELL, count: cells });
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const save = await page.evaluate(() => window.__timed);
    if (!target.floor) {
      await page.locator('ul li', { hasText: 'Newcomer' }).waitFor(); // really saved and listed
    }

    return {
      startEditing,
      dragCpuPerMove: ((after.TaskDuration - before.TaskDuration) * 1000) / steps,
      dragLatencyMedian: moves[Math.floor(moves.length / 2)],
      dragLatencyWorst: moves.at(-1),
      stopEditing,
      nameToGrid,
      save,
      // the two waits of adding a person; versions differ in which one includes the server
      addPerson: nameToGrid + save
    };
  } finally {
    await context.close();
  }
}
