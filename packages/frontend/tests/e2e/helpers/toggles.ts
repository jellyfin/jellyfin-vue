import type { Locator } from '@playwright/test';

/**
 * Starts waiting, in the page, for an open menu's `toggle` event that tells it has closed. The listener is in place when
 * this returns, so that what closes the menu next is seen: only then press the key or click that closes it.
 * @param menu - The open menu
 * @param read - What to read in the page at that moment (when the event runs), an attribute of an element by a selector
 * @returns A function that waits for the event and gives what was read, if anything
 */
export async function watchClosing(menu: Locator, read?: { selector: string; attribute: string }) {
  const key = `__e2eClosing${crypto.randomUUID()}`;
  const page = menu.page();

  await menu.evaluate((element, { watch, what }) => {
    Reflect.set(globalThis, watch, new Promise<string | undefined>((resolve) => {
      element.addEventListener('toggle', (event) => {
        if ((event as ToggleEvent).newState === 'closed') {
          resolve(what ? document.querySelector(what.selector)?.getAttribute(what.attribute) ?? undefined : undefined);
        }
      });
    }));
  }, { watch: key, what: read });

  return async () => await page.evaluate(watch => Reflect.get(globalThis, watch) as Promise<string | undefined>, key);
}
