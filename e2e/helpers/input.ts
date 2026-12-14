import type { CDPSession, Locator, Page, TestInfo } from '@playwright/test';

export type Point = { x: number; y: number };

export async function centerOf(locator: Locator): Promise<Point> {
  const box = await locator.boundingBox();
  if (!box) throw new Error('element not visible: ' + locator);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Center of an element once it has stopped moving (transitions, layout shifts). */
export async function stableCenter(locator: Locator): Promise<Point> {
  let prev = await centerOf(locator);
  let same = 0; // several in a row: a panel that slides down and back passes a spot twice
  for (let i = 0; i < 60; i++) {
    await locator.page().waitForTimeout(50);
    const next = await centerOf(locator);
    same = next.x === prev.x && next.y === prev.y ? same + 1 : 0;
    if (same === 4) return next;
    prev = next;
  }
  throw new Error('element never stopped moving: ' + locator);
}

export const cell = (page: Page, day: number, time: number) =>
  page.locator(`[data-day-index="${day}"][data-time-index="${time}"]`).first();

export const dayButton = (page: Page, day: string) => page.locator(`[data-day="${day}"]`);

/**
 * Real touch input. In Chromium this goes through the browser's input pipeline
 * (Input.dispatchTouchEvent), so the page receives the same pointer/touch/compat
 * mouse sequence a phone produces, including pointercancel when the browser
 * decides to scroll instead.
 */
export class CdpTouch {
  private constructor(
    private page: Page,
    private cdp: CDPSession
  ) {}

  static async create(page: Page) {
    return new CdpTouch(page, await page.context().newCDPSession(page));
  }

  async send(type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', points: Point[]) {
    await this.cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map((p, id) => ({ x: p.x, y: p.y, id }))
    });
  }

  async drag(
    from: Point,
    to: Point,
    { steps = 10, end = 'touchEnd' as 'touchEnd' | 'touchCancel' } = {}
  ) {
    await this.send('touchStart', [from]);
    for (let i = 1; i <= steps; i++) {
      await this.send('touchMove', [lerp(from, to, i / steps)]);
      await this.page.waitForTimeout(16);
    }
    await this.send(end, end === 'touchEnd' ? [] : [lerp(from, to, 1)]);
    await this.page.waitForTimeout(100);
  }

  async tap(at: Point) {
    await this.send('touchStart', [at]);
    await this.send('touchEnd', []);
    // compat mouse events / click arrive asynchronously after the tap gesture
    await this.page.waitForTimeout(400);
  }
}

export const lerp = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t
});

/**
 * WEAKER EVIDENCE: Playwright cannot produce a real touch drag in WebKit. This
 * dispatches synthetic PointerEvents + TouchEvents from page script, so it tests
 * our handlers inside the WebKit engine but NOT Safari's own gesture
 * recognition (scroll vs drag, touch-action, compat mouse events).
 */
export async function syntheticTouchDrag(page: Page, from: Point, to: Point, steps = 10) {
  await page.evaluate(
    ({ from, to, steps }) => {
      const at = (t: number) => ({
        x: from.x + (to.x - from.x) * t,
        y: from.y + (to.y - from.y) * t
      });
      const target = document.elementFromPoint(from.x, from.y)!;
      const fire = (type: string, p: { x: number; y: number }, buttons: number) => {
        target.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            composed: true,
            pointerId: 7,
            pointerType: 'touch',
            isPrimary: true,
            clientX: p.x,
            clientY: p.y,
            buttons,
            button: type === 'pointermove' ? -1 : 0
          })
        );
        // WebKit's Touch constructor is not exposed, so build a TouchEvent-shaped Event.
        const ttype = {
          pointerdown: 'touchstart',
          pointermove: 'touchmove',
          pointerup: 'touchend'
        }[type]!;
        const t = { identifier: 7, target, clientX: p.x, clientY: p.y };
        const live = type === 'pointerup' ? [] : [t];
        const ev = new Event(ttype, { bubbles: true, cancelable: true, composed: true });
        Object.defineProperty(ev, 'touches', { value: live });
        Object.defineProperty(ev, 'targetTouches', { value: live });
        Object.defineProperty(ev, 'changedTouches', { value: [t] });
        target.dispatchEvent(ev);
      };
      fire('pointerdown', from, 1);
      for (let i = 1; i <= steps; i++) fire('pointermove', at(i / steps), 1);
      fire('pointerup', to, 0);
    },
    { from, to, steps }
  );
}

/** Touch drag using the strongest method the engine supports. */
export async function touchDrag(page: Page, from: Point, to: Point, testInfo: TestInfo) {
  if (testInfo.project.name === 'pixel') {
    await (await CdpTouch.create(page)).drag(from, to);
  } else {
    testInfo.annotations.push({
      type: 'weaker-evidence',
      description:
        'WebKit touch drag is simulated with synthetic events (no real gesture recognition).'
    });
    await syntheticTouchDrag(page, from, to);
  }
}

/** Tap: real in both engines (CDP touch in Chromium, page.tap in WebKit). */
export async function touchTap(page: Page, at: Point, testInfo: TestInfo) {
  if (testInfo.project.name === 'pixel') {
    await (await CdpTouch.create(page)).tap(at);
  } else {
    await page.touchscreen.tap(at.x, at.y);
    await page.waitForTimeout(400);
  }
}

export async function mouseDrag(page: Page, from: Point, to: Point, steps = 10) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps });
  await page.mouse.up();
}

export const isTouchProject = (testInfo: TestInfo) =>
  testInfo.project.name === 'pixel' || testInfo.project.name === 'iphone';

/** Reads the debug harness's availability string, e.g. "0110,0000". */
type Harness = { availability(): string; days(): string };

export async function availability(page: Page) {
  return page.evaluate(() =>
    (window as unknown as { __harness: Harness }).__harness.availability()
  );
}

export async function selectedDays(page: Page) {
  return page.evaluate(() => (window as unknown as { __harness: Harness }).__harness.days());
}

/** Opens the no-database fixture page. */
export async function openHarness(page: Page, params: Record<string, string>) {
  await page.goto('/debug/touch?' + new URLSearchParams(params));
  await page.waitForFunction(() => '__harness' in window);
  // Put the component at the top of the viewport: elementFromPoint (used by the
  // components and by the browser for touch hit-testing) only sees visible pixels.
  const section = params.component === 'days' ? '[data-day]' : '[data-testid="grid-section"]';
  await page
    .locator(section)
    .first()
    .evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(50);
}

/** Builds an expected availability string from a list of selected [day, time] cells. */
export function expectedAvailability(
  days: number,
  slots: number,
  selected: Array<[number, number]>
) {
  const grid = Array.from({ length: days }, () => Array(slots).fill('0'));
  for (const [d, t] of selected) grid[d][t] = '1';
  return grid.map((r) => r.join('')).join(',');
}

export function rect(d0: number, t0: number, d1: number, t1: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let d = Math.min(d0, d1); d <= Math.max(d0, d1); d++)
    for (let t = Math.min(t0, t1); t <= Math.max(t0, t1); t++) out.push([d, t]);
  return out;
}
