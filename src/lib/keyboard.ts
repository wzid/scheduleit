/**
 * Wait until the on-screen keyboard has finished closing. Resolves to false if it is still open
 * after `limit` ms.
 *
 * Scrolling the page while the keyboard closes breaks iOS Safari: it goes on believing the
 * keyboard is open (visualViewport keeps the small height) and looks for position: fixed elements
 * where they would be then, so touches miss them and land elsewhere on the page.
 */
export function keyboardClosed(limit = 1000): Promise<boolean> {
  const viewport = window.visualViewport;
  // browser bars change the height a little, a keyboard takes far more
  const closed = () => !viewport || viewport.height * viewport.scale > window.innerHeight - 120;
  if (!viewport || closed()) return Promise.resolve(true);

  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      viewport.removeEventListener('resize', check);
      resolve(closed());
    };
    const check = () => closed() && done();
    const timer = setTimeout(done, limit);
    viewport.addEventListener('resize', check);
  });
}
