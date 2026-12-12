import { tick } from 'svelte';
import type { ActionResult, SubmitFunction } from '@sveltejs/kit';

export type FieldErrors<T> = { [K in keyof T]?: string[] & { _errors?: string[] } };

/**
 * For `use:enhance`. Posts `values()` as ordinary form fields (arrays as repeated fields), which
 * the server validates with the same zod schema as ever, and hands back the result. Submitting
 * again while a request is under way does nothing. The first message marked data-invalid is scrolled
 * into view.
 */
export function submitter<T extends Record<string, unknown>>(options: {
  values: () => T;
  onErrors: (errors: FieldErrors<T>) => void;
  onResult: (result: ActionResult) => Promise<void> | void;
}): SubmitFunction {
  let busy = false;
  return ({ formData, formElement, cancel }) => {
    if (busy) return cancel();
    busy = true;
    for (const [name, value] of Object.entries(options.values())) {
      for (const item of Array.isArray(value) ? value : [value])
        formData.append(name, String(item));
    }
    return async ({ result }) => {
      try {
        const form = 'data' in result ? result.data?.form : undefined;
        if (form) options.onErrors(form.errors ?? {});
        await options.onResult(result);
        await showFirstError(formElement);
      } finally {
        busy = false;
      }
    };
  };
}

async function showFirstError(form: HTMLElement) {
  await tick();
  const box = form.querySelector('[data-invalid]')?.getBoundingClientRect();
  if (!box || (box.top >= 0 && box.bottom <= window.innerHeight)) return;
  // a little above the middle of the screen
  window.scrollTo({
    top: box.top + window.scrollY - window.innerHeight / 2.25,
    behavior: 'smooth'
  });
}

/**
 * Runs `go`, and answers its first request for `pathname` with `body`, which the server already
 * sent. SvelteKit fetches page data through window.fetch so that it can be replaced; should that
 * ever change, the request just goes to the server. Without a `body` nothing is different.
 */
export async function answerOnce(pathname: string, body: string | null, go: () => Promise<void>) {
  const original = window.fetch;
  const restore = () => {
    if (window.fetch === patched) window.fetch = original;
  };
  const patched: typeof fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    if (body === null || url.pathname !== pathname) return original(input, init);
    restore();
    return Promise.resolve(new Response(body, { headers: { 'content-type': 'application/json' } }));
  };
  window.fetch = patched;
  try {
    await go();
  } finally {
    restore();
  }
}
