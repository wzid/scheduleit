// What the date type dropdown and the time zone box have in common: a list that opens next to its
// trigger, a highlighted option moved with the arrow keys, and closing on Escape or a click outside.
import { tick } from 'svelte';

const GAP = 5; // px between trigger and list
const MARGIN = 8; // px the list keeps from the edge of the screen

export class Listbox {
  open = $state(false);
  /** Index of the highlighted option (pointer or arrow keys), -1 for none. */
  highlighted = $state(-1);
  /** True when the list opens upwards because there is no room below. */
  above = $state(false);

  readonly id: string;
  trigger = $state<HTMLElement>();
  menu = $state<HTMLElement>();
  #unlock: (() => void) | null = null;

  constructor(id: string) {
    this.id = id;
    $effect(() => {
      if (!this.open) return;
      const { trigger, menu } = this;
      if (trigger && menu) {
        const { top, bottom } = trigger.getBoundingClientRect();
        const below = window.innerHeight - bottom - GAP - MARGIN;
        this.above = menu.offsetHeight > below && top - GAP - MARGIN > below;
      }
      const onClick = (e: MouseEvent) => {
        const target = e.target as Node;
        if (!this.trigger?.contains(target) && !this.menu?.contains(target)) this.hide();
      };
      const onKeydown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') this.hide();
      };
      document.addEventListener('click', onClick, true);
      document.addEventListener('keydown', onKeydown);
      const unlock = lockScroll();
      return () => {
        document.removeEventListener('click', onClick, true);
        document.removeEventListener('keydown', onKeydown);
        unlock();
      };
    });
  }

  show(highlighted = -1) {
    this.open = true;
    this.highlighted = highlighted;
  }

  hide() {
    this.open = false;
    this.highlighted = -1;
  }

  optionId = (index: number) => `${this.id}-${index}`;

  /** Id of the highlighted option, for the trigger's aria-activedescendant. */
  get activeOption() {
    return this.open && this.highlighted >= 0 ? this.optionId(this.highlighted) : undefined;
  }

  /** Arrow, Page, Home and End keys. Returns false for any other key. */
  async moveHighlight(key: string, count: number) {
    const last = count - 1;
    const at = this.highlighted;
    const to = {
      ArrowDown: at === last ? 0 : at + 1,
      ArrowUp: at <= 0 ? last : at - 1,
      PageDown: at + 10 > last ? 0 : at + 10,
      PageUp: at - 10 <= 0 ? last : at - 10,
      Home: 0,
      End: last
    }[key];
    if (to === undefined) return;
    this.highlighted = to;
    await tick();
    document.getElementById(this.optionId(to))?.scrollIntoView({ block: 'nearest' });
  }
}

export const MOVE_KEYS = ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End'];

/** Keeps the page still while a list is open, without it jumping when the scrollbar goes away. */
function lockScroll() {
  const { body, documentElement } = document;
  const before = body.style.cssText;
  const scrollbar = window.innerWidth - documentElement.clientWidth;
  body.style.overflow = 'hidden';
  if (scrollbar) {
    body.style.paddingRight = `calc(${getComputedStyle(body).paddingRight} + ${scrollbar}px)`;
  }
  return () => (body.style.cssText = before);
}
