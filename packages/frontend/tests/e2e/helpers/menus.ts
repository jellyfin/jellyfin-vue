import { expect, type Locator, type Page } from '@playwright/test';

/**
 * The open menus of the page: its popovers that are open, but for the tooltips (which are popovers too) and the layer the
 * messages (snackbars) are shown in
 * @param page - A page of the app
 */
export function openMenus(page: Page) {
  return page.locator('[popover="auto"]:popover-open, [popover="manual"]:popover-open:not([role="tooltip"]):not(:has(> .v-snackbar))');
}

/**
 * The entries of a menu: its list's items, which are options where the list shows a selection
 * @param menu - The open menu
 */
export function menuEntries(menu: Locator) {
  return menu.getByRole('option').or(menu.getByRole('listitem')).or(menu.getByRole('menuitem'));
}

/**
 * The menu a button opens: the popover its invoker attribute (`commandfor`) names
 * @param page - A page of the app
 * @param button - The button that opens the menu, an invoker
 */
export async function menuOf(page: Page, button: Locator) {
  const id = await button.getAttribute('commandfor');

  if (!id) {
    throw new Error('The button is no invoker of a menu');
  }

  return page.locator(`[id=${JSON.stringify(id)}]`);
}

/**
 * Waits until an open menu has ended its opening: no animation runs on it, and its box is the same in two
 * consecutive checks. While it opens, its box is scaled and it may ignore the pointer.
 * @param menu - The open menu, or the list of its entries
 */
export async function opened(menu: Locator) {
  let previous: string | undefined;

  await expect.poll(async () => {
    const state = await menu.evaluate(async (list) => {
      // The opening animation may start from the first layout of the open menu, a frame after it opened
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

      // Only finite animations: a spinner in the menu runs for ever
      const animated = document.getAnimations().some((animation) => {
        const target = animation.effect instanceof KeyframeEffect ? animation.effect.target : undefined;

        return target && Number.isFinite(animation.effect?.getComputedTiming().endTime) && (target.contains(list) || list.contains(target));
      });
      const { x, y, width, height } = list.getBoundingClientRect();

      return animated ? undefined : JSON.stringify([x, y, width, height]);
    });
    const ended = state !== undefined && state === previous;

    previous = state;

    return ended;
  }, { message: 'the menu ends its opening' }).toBe(true);
}

/**
 * Opens the menu of a button with a click, and waits until the menu has ended its opening
 * @param page - A page of the app
 * @param button - The button that opens the menu, an invoker
 * @returns The menu once it is open
 */
export async function openMenu(page: Page, button: Locator) {
  const menu = await menuOf(page, button);

  await button.click();
  await expect(menu).toBeVisible();
  await opened(menu);

  return menu;
}
