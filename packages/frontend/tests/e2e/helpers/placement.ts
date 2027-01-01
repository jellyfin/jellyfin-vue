import { expect, type Locator, type Page } from '@playwright/test';
import { boxOf, isTopmost } from './geometry.ts';
import { menuEntries } from './menus.ts';

/**
 * The margin menus keep from the viewport's edges they grow towards: 3 steps of the theme's spacing, in pixels
 * @param page - A page of the app
 */
export async function menuMargin(page: Page) {
  return await page.evaluate(() => {
    const probe = document.createElement('div');

    probe.style.inlineSize = 'calc(var(--spacing) * 3)';
    document.body.append(probe);

    const { width } = probe.getBoundingClientRect();

    probe.remove();

    return width;
  });
}

/**
 * Checks where an open menu is in the window, for a button at any place in it: on the side of the button with the most
 * room (the block axis is the menu's own choice, between above and below), touching the button, inside the window with at
 * least the margin on the sides it grows towards, and squeezing none of its entries. Layout rounding (at most 1 px) is
 * the measurement's precision.
 * @param page - A page of the app or the server's pages
 * @param button - The button that opened the menu
 * @param menu - The open menu, once it has ended its opening
 */
export async function expectMenuPlaced(page: Page, button: Locator, menu: Locator) {
  const [anchor, box, margin] = await Promise.all([boxOf(button), boxOf(menu), menuMargin(page)]);
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  const rtl = await menu.evaluate(element => getComputedStyle(element).direction === 'rtl');
  const below = height - anchor.bottom >= anchor.top;

  // The menu sits on the side with more room, against the button
  expect(below ? box.top - anchor.bottom : anchor.top - box.bottom, `the menu touches its button, ${below ? 'below' : 'above'} it (the side with more room)`).toBeLessThanOrEqual(1);
  expect(below ? box.top - anchor.bottom : anchor.top - box.bottom, 'the menu does not overlap its button').toBeGreaterThanOrEqual(-1);

  // It grows towards the far side in the block axis, and towards the side its alignment leaves free in the inline axis
  if (below) {
    expect(box.bottom, 'the menu keeps the margin from the window\'s bottom edge').toBeLessThanOrEqual(height - margin + 1);
  } else {
    expect(box.top, 'the menu keeps the margin from the window\'s top edge').toBeGreaterThanOrEqual(margin - 1);
  }

  // Aligned with the button's start edge, it grows towards the inline end, else towards the inline start
  const startAligned = Math.abs(rtl ? box.right - anchor.right : box.left - anchor.left) <= Math.abs(rtl ? box.left - anchor.left : box.right - anchor.right);
  const growsRight = rtl ? !startAligned : startAligned;

  if (growsRight) {
    expect(box.right, 'the menu keeps the margin from the window\'s right edge').toBeLessThanOrEqual(width - margin + 1);
  } else {
    expect(box.left, 'the menu keeps the margin from the window\'s left edge').toBeGreaterThanOrEqual(margin - 1);
  }

  const squeezed = await menuEntries(menu).evaluateAll(entries => entries.filter(entry => [entry, ...entry.querySelectorAll('*')]
    .some(part => part.scrollWidth > part.clientWidth + 1)).map(entry => entry.textContent.trim()));

  expect(squeezed, 'entries whose text is cut').toEqual([]);
}

/**
 * Checks that the last entry of a menu can be reached: scrolled to inside the menu, it is inside the menu's box and the
 * topmost element at its centre
 * @param menu - The open menu
 */
export async function expectLastEntryReachable(menu: Locator) {
  const last = menuEntries(menu).last();

  await last.scrollIntoViewIfNeeded();

  const [menuBox, entryBox] = await Promise.all([boxOf(menu), boxOf(last)]);

  expect(entryBox.bottom, 'the last entry is inside the menu, above its bottom edge').toBeLessThanOrEqual(menuBox.bottom + 1);
  expect(entryBox.top, 'the last entry is inside the menu, under its top edge').toBeGreaterThanOrEqual(menuBox.top - 1);
  expect(await isTopmost(last), 'the last entry is the topmost element at its centre').toBe(true);
}
