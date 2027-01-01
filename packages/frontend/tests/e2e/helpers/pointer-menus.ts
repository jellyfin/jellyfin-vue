import { expect, type Locator, type Page } from '@playwright/test';
import { t } from '@jellyfin-vue/e2e/strings';
import type { Box } from './geometry.ts';
import { opened } from './menus.ts';

/**
 * The entries of an item's menu that show: the list items with the Shuffle entry every item has. It needs neither the
 * menu's popover nor its invoker, so it finds the menu of the page whatever opens it (the page's own lists hold no such entry).
 * @param page - A page of the app
 */
export function itemMenuEntries(page: Page) {
  return page.getByRole('list').filter({ has: page.getByRole('listitem').filter({ hasText: t('shuffle') }) }).getByRole('listitem');
}

/**
 * The box of the item menu that shows: its popover, or the layer of the menu of an older page that holds its list
 * @param page - A page of the app
 * @returns `undefined` while the menu doesn't show
 */
export async function shownItemMenuBox(page: Page): Promise<Box | undefined> {
  const [box] = await itemMenuEntries(page).filter({ visible: true }).evaluateAll(entries => entries.slice(0, 1).map((entry) => {
    const menu = entry.closest('[popover], .v-overlay__content') ?? entry.parentElement!;
    const { left, top, right, bottom } = menu.getBoundingClientRect();

    return { left, top, right, bottom };
  }));

  return box;
}

/**
 * Right clicks at a point and waits until the item menu shows, and is placed: not animated, the same box in two
 * consecutive checks
 * @param page - A page of the app
 * @param at - The point, in the window's coordinates
 * @returns The menu's box
 */
export async function rightClickForMenu(page: Page, at: { x: number; y: number }) {
  await page.mouse.move(at.x, at.y);
  await page.mouse.click(at.x, at.y, { button: 'right' });

  const entries = itemMenuEntries(page);

  await expect(entries.filter({ visible: true }).first(), 'a menu opens at the right click').toBeVisible();

  await opened(entries.filter({ visible: true }).first());

  const menus = await entries.filter({ visible: true }).evaluateAll(shown => new Set(shown.map(entry => entry.closest('[popover], .v-overlay__content') ?? entry.parentElement)).size);

  expect(menus, 'the right click opens one menu').toBe(1);

  return (await shownItemMenuBox(page))!;
}

/**
 * Checks that a menu opened at the point of a right click: the pointer is on the menu's top or bottom edge, and inside its
 * horizontal span. Layout rounding (1 px) is the only allowance.
 * @param menu - The menu's box
 * @param pointer - Where the right click was, in the window's coordinates
 */
export function expectAtPointer(menu: Box, pointer: { x: number; y: number }) {
  expect(Math.min(Math.abs(menu.top - pointer.y), Math.abs(menu.bottom - pointer.y)), `the menu's top or bottom edge is at the pointer (y ${pointer.y}, the menu from ${menu.top} to ${menu.bottom})`).toBeLessThanOrEqual(1);
  expect(pointer.x, `the pointer is inside the menu's width (x ${pointer.x}, the menu from ${menu.left} to ${menu.right})`).toBeGreaterThanOrEqual(menu.left - 1);
  expect(pointer.x, `the pointer is inside the menu's width (x ${pointer.x}, the menu from ${menu.left} to ${menu.right})`).toBeLessThanOrEqual(menu.right + 1);
}

/**
 * The middle of an element, in the window's coordinates
 * @param locator - The element, scrolled into view
 */
export async function middleOf(locator: Locator) {
  await locator.scrollIntoViewIfNeeded();

  const box = (await locator.boundingBox())!;

  return { x: Math.round(box.x + (box.width / 2)), y: Math.round(box.y + (box.height / 2)) };
}

/**
 * The box of an element once it stays where it is: the page may still be scrolling or placing its virtual items
 * @param locator - The element
 */
export async function settledBox(locator: Locator): Promise<Box> {
  let previous: string | undefined;

  await expect.poll(async () => {
    await locator.page().evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });

    const box = JSON.stringify(await locator.boundingBox());
    const same = box === previous;

    previous = box;

    return same;
  }, { message: 'the element stays where it is' }).toBe(true);

  const { x, y, width, height } = (await locator.boundingBox())!;

  return { left: x, top: y, right: x + width, bottom: y + height };
}
