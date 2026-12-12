// What is measured, and how. Runs in a real Chromium through Playwright.
import {
  CELL,
  EDIT_CELL,
  HOSTS,
  PAGES,
  QUIET_MS,
  SETTLE_TIMEOUT_MS,
  VIEWER_TIME_ZONE,
  VIEW_CELL
} from './config.mjs';

const origin = `https://${HOSTS.app}`;

// --- in the page ------------------------------------------------------------------------------

/** Records load metrics. Added before any page script runs. */
function observeLoad({ kind, cells, CELL }) {
  const m = (window.__bench = { lcp: null, cls: 0, longTasks: [], hydrated: null, content: null });
  const observe = (type, fn) =>
    new PerformanceObserver((list) => list.getEntries().forEach(fn)).observe({
      type,
      buffered: true
    });
  observe('largest-contentful-paint', (e) => (m.lcp = e.startTime));
  observe('layout-shift', (e) => !e.hadRecentInput && (m.cls += e.value));
  observe('longtask', (e) => m.longTasks.push([e.startTime, e.duration]));

  // The app's own "listeners are attached" marker (not present on main).
  const marker = new MutationObserver(() => {
    if (document.documentElement?.dataset.hydrated !== 'true') return;
    m.hydrated = performance.now();
    marker.disconnect();
  });
  marker.observe(document, {
    attributes: true,
    subtree: true,
    attributeFilter: ['data-hydrated']
  });

  // The thing people came for is on the screen: the whole calendar, or every cell of the grid.
  // A skeleton or a half rendered grid does not count.
  const complete = () =>
    kind === 'create'
      ? document.querySelectorAll('[role=gridcell]').length >= 28 &&
        document.querySelector('button[type=submit]')
      : document.querySelectorAll(CELL).length >= cells;
  const channel = new MessageChannel();
  channel.port1.onmessage = () => (m.content = performance.now());
  const check = () => (complete() ? channel.port2.postMessage(0) : requestAnimationFrame(check));
  requestAnimationFrame(check);
}

/**
 * Finds out when the page really answers, on any version: keeps pressing a control from the moment
 * it exists until the press has its effect. Separate visits, so it cannot disturb the load metrics.
 */
function probeControls({ kind }) {
  const press = (el) => {
    const o = { bubbles: true, cancelable: true, composed: true, button: 0, view: window };
    const pointer = { ...o, pointerId: 1, isPrimary: true, pointerType: 'mouse' };
    el.dispatchEvent(new PointerEvent('pointerdown', { ...pointer, buttons: 1 }));
    el.dispatchEvent(new MouseEvent('mousedown', { ...o, buttons: 1 }));
    el.dispatchEvent(new PointerEvent('pointerup', pointer));
    el.dispatchEvent(new MouseEvent('mouseup', o)); // main's buttons act on mouseup
    el.dispatchEvent(new MouseEvent('click', { ...o, detail: 1 }));
  };
  const calendar = () => {
    let el = document.querySelector('form table');
    while (el && el.querySelectorAll('button').length < 2) el = el.parentElement;
    return el;
  };
  let month = null;
  const steps =
    kind === 'create'
      ? [
          // the calendar's "next month" button changes the month
          {
            done: () => month !== null && calendar() && calendar().textContent !== month,
            act: () => {
              const el = calendar();
              if (!el) return;
              month ??= el.textContent;
              press(el.querySelectorAll('button')[1]);
            }
          },
          // the date type dropdown opens
          {
            done: () => document.querySelectorAll('[role=option]').length >= 2,
            act: () => {
              const trigger = [...document.querySelectorAll('form button[type=button]')].find((b) =>
                b.textContent.includes('Specific dates')
              );
              if (trigger) press(trigger);
            }
          }
        ]
      : [
          // "Record availability" opens the name form
          {
            done: () => document.querySelector('input[placeholder="Your name"]'),
            act: () => {
              const button = [...document.querySelectorAll('button')].find((b) =>
                b.textContent.includes('Record availability')
              );
              if (button) press(button);
            }
          }
        ];
  const tick = () => {
    while (steps.length && steps[0].done()) steps.shift();
    if (!steps.length) {
      window.__usable = performance.now();
      return;
    }
    steps[0].act();
    setTimeout(tick, 10);
  };
  setTimeout(tick, 0);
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

export async function openContext(browser, profile) {
  const context = await browser.newContext({
    ...profile.context,
    timezoneId: VIEWER_TIME_ZONE,
    locale: 'en-US'
  });
  context.setDefaultTimeout(SETTLE_TIMEOUT_MS);
  return context;
}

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

const isScript = (r) => /javascript/.test(r.type ?? '');

/** One plain visit. Nothing touches the page until it has settled. */
async function load(context, edge, profile, target) {
  const { page, cdp } = await newPage(context, profile);
  await page.addInitScript(observeLoad, { kind: target.kind, cells: target.cells, CELL });
  await page.goto(origin + target.path, { waitUntil: 'commit' });
  await settle(page, edge);
  const inPage = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null;
    const { lcp, cls, longTasks, hydrated, content } = window.__bench;
    const blocking = longTasks
      .filter(([start, duration]) => start + duration > (fcp ?? 0))
      .reduce((sum, [, duration]) => sum + Math.max(0, duration - 50), 0);
    return {
      ttfb: nav.responseStart,
      fcp,
      lcp,
      content,
      hydrated,
      load: nav.loadEventEnd,
      tbt: blocking,
      cls
    };
  });
  const cpu = await metricsOf(cdp);
  const network = await edge.send('stats');
  await page.close();
  return {
    ...inPage,
    mainThreadMs: cpu.TaskDuration * 1000,
    domNodes: cpu.Nodes,
    bytes: network.bytesDown,
    jsBytes: network.requests.filter(isScript).reduce((sum, r) => sum + r.bytes, 0),
    requests: network.requests.length,
    dbTrips: network.dbTrips
  };
}

/** One visit that keeps pressing the controls until they work. */
async function probe(context, edge, profile, target) {
  const { page } = await newPage(context, profile);
  await page.addInitScript(probeControls, { kind: target.kind });
  await page.goto(origin + target.path, { waitUntil: 'commit' });
  const usable = await (
    await page.waitForFunction(() => window.__usable, null, { polling: 100 })
  ).jsonValue();
  await settle(page, edge);
  await page.close();
  return { usable };
}

/**
 * Cold and repeat visit. For the repeat visit the browser keeps its caches, but connections are
 * closed and service workers are stopped, as they would be when someone comes back later.
 */
export async function coldAndWarm(browser, edge, profile, target, visit) {
  const fn = visit === 'probe' ? probe : load;
  const context = await openContext(browser, profile);
  try {
    await edge.send('begin', {});
    const cold = await fn(context, edge, profile, target);

    const { page, cdp } = await newPage(context, profile);
    await cdp.send('ServiceWorker.enable');
    await cdp.send('ServiceWorker.stopAllWorkers');
    await page.close();
    await edge.send('begin', { keepData: true });
    const warm = await fn(context, edge, profile, target);
    return { cold, warm };
  } finally {
    await context.close();
  }
}

/** Fill in the create form, submit, and wait for the new event's grid. */
export async function createToEvent(browser, edge, profile) {
  const context = await openContext(browser, profile);
  try {
    await edge.send('begin', {});
    const { page } = await newPage(context, profile);
    await page.addInitScript(observeLoad, { kind: 'create', CELL });
    await page.goto(origin + PAGES.create.path, { waitUntil: 'commit' });
    await settle(page, edge);

    await page.getByPlaceholder('Your event name...').fill('Bench event');
    // next month: every day in it can be picked
    const next = await page.evaluateHandle(() => {
      let calendar = document.querySelector('form table');
      while (calendar.querySelectorAll('button').length < 2) calendar = calendar.parentElement;
      return calendar.querySelectorAll('button')[1];
    });
    await next.asElement().click();
    for (const day of ['10', '11']) {
      await page.locator('form [role=gridcell]').getByText(day, { exact: true }).first().click();
    }
    await page.evaluate(armTimer, { event: 'mouseup', selector: CELL, count: 1, path: '/e/' });
    await page.locator('form button[type=submit]').click();
    return { createToEvent: await page.evaluate(() => window.__timed) };
  } finally {
    await context.close();
  }
}

/** Editing on the heavy event: start, drag, stop, and add a new person. */
export async function interactions(browser, edge, profile) {
  const { cells, path } = PAGES.heavy;
  const context = await openContext(browser, profile);
  try {
    await edge.send('begin', {});
    const { page, cdp } = await newPage(context, profile);
    await page.addInitScript(observeLoad, { kind: 'event', cells, CELL });
    await page.goto(origin + path, { waitUntil: 'commit' });
    await settle(page, edge);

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

    // back to viewing
    await page.evaluate(armTimer, { event: 'keydown', selector: VIEW_CELL, count: cells });
    await page.keyboard.press('Escape');
    const stopEditing = await page.evaluate(() => window.__timed);
    await settle(page, edge);

    // a new person: name form, rate limit, database, then the editable grid
    await page.getByRole('button', { name: 'Record availability' }).click();
    await page.getByPlaceholder('Your name').fill('Newcomer');
    await page.waitForTimeout(600); // the form slides in
    await page.evaluate(armTimer, { event: 'mouseup', selector: EDIT_CELL, count: cells });
    await page.locator('form[action="?/addUser"] button[type=submit]').click();
    const addPerson = await page.evaluate(() => window.__timed);

    return {
      startEditing,
      dragCpuPerMove: ((after.TaskDuration - before.TaskDuration) * 1000) / steps,
      dragLatencyMedian: moves[Math.floor(moves.length / 2)],
      dragLatencyWorst: moves.at(-1),
      stopEditing,
      addPerson
    };
  } finally {
    await context.close();
  }
}
