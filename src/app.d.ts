// See https://kit.svelte.dev/docs/types#app
// for information about these interfaces
declare global {
  namespace App {
    // interface Error {}
    // interface Locals {}
    // interface PageData {}
    // interface Platform {}
  }
  interface Window {
    /** Buttons clicked before the page's code ran, see app.html. */
    earlyClicks?: HTMLElement[];
  }
}

export {};
