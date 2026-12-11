<script lang="ts">
  import { page } from '$app/state';
  import { onMount, tick } from 'svelte';
  import { writable } from 'svelte/store';
  import DayTimeRange from '$lib/components/DayTimeRange.svelte';
  import DaySelector from '$lib/components/DaySelector.svelte';
  import type { DayAbbreviation, User } from '$lib/constants';

  // ---- fixture props from the query string --------------------------------
  // ?tz=America/Chicago&start=9&end=17&dates=2027-03-13,2027-03-14
  // ?type=days&days=M,T,W  &recording=0  &component=days
  const q = page.url.searchParams;
  const timeZone = q.get('tz') ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const startTime = Number(q.get('start') ?? 9);
  const endTime = Number(q.get('end') ?? 12);
  const type = q.get('type') === 'days' ? 'days' : 'dates';
  const dates = (q.get('dates') ?? '2027-01-04,2027-01-05,2027-01-06').split(',');
  const weekDays = (q.get('days') ?? 'M,T,W').split(',') as DayAbbreviation[];
  const component = q.get('component') ?? 'both';
  let recording = $state(q.get('recording') !== '0');
  const users: User[] = JSON.parse(q.get('users') ?? '[]');
  const activeUserId = q.get('activeUserId');

  const timeline =
    type === 'days'
      ? ({ type: 'days', days: weekDays } as const)
      : ({ type: 'dates', dates } as const);

  let grid: DayTimeRange | undefined = $state();
  const days = writable<DayAbbreviation[]>([]);

  // ---- state readouts (re-read after every logged event) -------------------
  let availability = $state('');
  let selectedDays = $state('');
  days.subscribe((d) => (selectedDays = d.join(',')));

  function refresh() {
    availability = grid?.getAvailabilityString() ?? '';
  }

  // ---- event log -------------------------------------------------------------
  type Row = string;
  let rows: Row[] = $state([]);
  let paused = $state(false);
  const t0 = performance.now();

  const TYPES = [
    'pointerdown',
    'pointermove',
    'pointerup',
    'pointercancel',
    'pointerover',
    'pointerout',
    'gotpointercapture',
    'lostpointercapture',
    'touchstart',
    'touchmove',
    'touchend',
    'touchcancel',
    'mousedown',
    'mousemove',
    'mouseover',
    'mouseup',
    'click',
    'contextmenu',
    'dragstart',
    'selectstart',
    'scroll',
    'blur',
    'focus',
    'visibilitychange',
    'keydown'
  ];

  function cellLabel(el: EventTarget | null) {
    if (!(el instanceof Element)) return String(el?.constructor?.name ?? el);
    const c = el.closest('[data-day-index],[data-day]');
    if (c?.hasAttribute('data-day-index'))
      return `cell(${c.getAttribute('data-day-index')},${c.getAttribute('data-time-index')})`;
    if (c?.hasAttribute('data-day')) return `day(${c.getAttribute('data-day')})`;
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '');
  }

  function describe(e: Event): string {
    const t = (performance.now() - t0).toFixed(0).padStart(6);
    const parts = [t, e.type.padEnd(18), cellLabel(e.target)];
    if (e instanceof PointerEvent) {
      parts.push(`${e.pointerType}#${e.pointerId}${e.isPrimary ? '' : ' 2nd'}`);
      parts.push(`@${e.clientX.toFixed(0)},${e.clientY.toFixed(0)}`);
      parts.push(`btn=${e.buttons}`);
      const under = document.elementFromPoint(e.clientX, e.clientY);
      parts.push(`under=${cellLabel(under)}`);
    } else if (typeof TouchEvent !== 'undefined' && e instanceof TouchEvent) {
      const ch = e.changedTouches[0];
      parts.push(`touches=${e.touches.length}`);
      if (ch) {
        parts.push(`@${ch.clientX.toFixed(0)},${ch.clientY.toFixed(0)}`);
        parts.push(`under=${cellLabel(document.elementFromPoint(ch.clientX, ch.clientY))}`);
      }
    } else if (e instanceof MouseEvent) {
      parts.push(`@${e.clientX.toFixed(0)},${e.clientY.toFixed(0)} btn=${e.buttons}`);
    } else if (e instanceof KeyboardEvent) {
      parts.push(e.key);
    }
    parts.push(`cancelable=${e.cancelable ? 1 : 0}`);
    return parts.join(' ');
  }

  // Coalesce move spam: only log the first move of a run plus every 10th.
  let lastType = '';
  let runLength = 0;

  function log(e: Event) {
    if (paused) return;
    const isMove = e.type.endsWith('move');
    runLength = e.type === lastType ? runLength + 1 : 0;
    lastType = e.type;
    // Read selection after the component's own handlers have run.
    queueMicrotask(async () => {
      await tick();
      const before = availability + '|' + selectedDays;
      refresh();
      const changed = before !== availability + '|' + selectedDays;
      if (isMove && runLength % 10 !== 0 && !changed) return;
      rows.push(
        describe(e) +
          ` prevented=${e.defaultPrevented ? 1 : 0}` +
          (changed ? '  *SELECTION CHANGED*' : '')
      );
      if (rows.length > 600) rows.splice(0, rows.length - 600);
    });
  }

  let envInfo = $state('');

  onMount(() => {
    const target = window;
    for (const type of TYPES) {
      // capture + passive so the logger never changes behaviour
      target.addEventListener(type, log, { capture: true, passive: true });
    }
    document.addEventListener('visibilitychange', log, { capture: true, passive: true });
    const cell = document.querySelector('[data-day-index]');
    const gridWrapper = cell?.closest('.w-fit');
    envInfo = [
      `ua=${navigator.userAgent}`,
      `maxTouchPoints=${navigator.maxTouchPoints}`,
      `pointer:coarse=${matchMedia('(pointer: coarse)').matches}`,
      `viewport=${innerWidth}x${innerHeight} dpr=${devicePixelRatio}`,
      `tz(viewer)=${Intl.DateTimeFormat().resolvedOptions().timeZone} tz(event)=${timeZone}`,
      `cell touch-action=${cell ? getComputedStyle(cell).touchAction : 'n/a'}`,
      `wrapper touch-action=${gridWrapper ? getComputedStyle(gridWrapper).touchAction : 'n/a'}`
    ].join('\n');
    refresh();
    // test hook for Playwright: read state directly instead of the lagging readout
    (window as unknown as { __harness: unknown }).__harness = {
      availability: () => grid?.getAvailabilityString() ?? '',
      days: () => selectedDays
    };
    return () => {
      for (const type of TYPES) target.removeEventListener(type, log, { capture: true });
    };
  });

  async function copyLog() {
    const text =
      envInfo +
      '\n---\n' +
      rows.join('\n') +
      '\n---\navailability=' +
      availability +
      '\ndays=' +
      selectedDays;
    try {
      await navigator.clipboard.writeText(text);
      alert('Copied ' + rows.length + ' lines');
    } catch {
      // iOS may refuse clipboard access over plain http; fall back to selecting the textarea
      const ta = document.getElementById('log-text') as HTMLTextAreaElement;
      ta.value = text;
      ta.select();
    }
  }
</script>

<div class="space-y-4 pb-24" data-testid="debug-touch">
  <h1 class="text-xl">Touch / pointer debug harness</h1>
  <p class="text-sm text-zinc-400">
    Try: drag down a column; drag across days; release outside the grid; start a drag then scroll;
    put a second finger down mid-drag. Then press "Copy log" and paste it back.
  </p>
  <div class="flex flex-wrap gap-2 text-sm">
    <button class="rounded bg-zinc-700 px-3 py-1" onclick={copyLog}>Copy log</button>
    <button class="rounded bg-zinc-700 px-3 py-1" onclick={() => (rows = [])}>Clear</button>
    <button class="rounded bg-zinc-700 px-3 py-1" onclick={() => (paused = !paused)}
      >{paused ? 'Resume' : 'Pause'} logging</button
    >
    <button class="rounded bg-zinc-700 px-3 py-1" onclick={() => (recording = !recording)}
      >recording={recording ? 'on' : 'off'}</button
    >
  </div>
  <pre class="whitespace-pre-wrap text-[10px] text-zinc-500">{envInfo}</pre>
  <p class="font-mono text-xs" data-testid="availability">availability={availability}</p>
  <p class="font-mono text-xs" data-testid="selected-days">days={selectedDays}</p>

  {#if component === 'both' || component === 'days'}
    <section>
      <h2 class="text-sm text-zinc-400">DaySelector (create-event page)</h2>
      <DaySelector value={days} />
    </section>
  {/if}

  {#if component === 'both' || component === 'grid'}
    <section data-testid="grid-section">
      <h2 class="text-sm text-zinc-400">DayTimeRange (event page)</h2>
      <DayTimeRange
        bind:this={grid}
        {users}
        {recording}
        saveAvailability={() => {}}
        cancel={() => {}}
        {startTime}
        {endTime}
        {activeUserId}
        {timeline}
        {timeZone}
      />
    </section>
  {/if}

  <!-- extra scroll room so "scroll vs drag" can be tried -->
  <div class="h-[60vh] rounded border border-dashed border-zinc-700 p-2 text-xs text-zinc-500">
    empty area (release here to test "release outside the grid")
  </div>

  <textarea id="log-text" class="h-40 w-full bg-zinc-900 font-mono text-[10px]" readonly
    >{rows.join('\n')}</textarea
  >
  <ol class="font-mono text-[10px] leading-tight text-zinc-300" data-testid="event-log">
    {#each rows as row}<li>{row}</li>{/each}
  </ol>
</div>
