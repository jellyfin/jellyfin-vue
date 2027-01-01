import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { userButton } from './helpers/app.ts';
import { boxOf } from './helpers/geometry.ts';
import { chooseLanguage } from './helpers/language.ts';
import { openLibraryCard, toolbarButton } from './helpers/library.ts';
import { menuEntries, openMenu } from './helpers/menus.ts';

/*
 * In a right-to-left language, menus mirror with the rest of the app.
 */

test('in a right-to-left language the menus mirror: their direction, the place of their icons, and the edge they align with', async ({ app, libraryId, mediaItem }) => {
  await openLibraryCard(app, libraryId('movies'), mediaItem('library-movie-1').Name ?? '');

  // The buttons are found by their menus' ids from now on: the names and texts the helpers look for are in English
  const invokers = await Promise.all([toolbarButton(app, 'sort'), userButton(app)].map(button => button.getAttribute('commandfor')));
  const [sortButton, accountButton] = invokers.map(id => app.locator(`[commandfor=${JSON.stringify(id)}]`));

  await chooseLanguage(app, 'ar');
  await expect(app.locator('html')).toHaveAttribute('dir', 'rtl');

  const sortMenu = await openMenu(app, sortButton!);

  expect(await sortMenu.evaluate(element => getComputedStyle(element).direction), 'the sort menu is right to left').toBe('rtl');

  const [button, menu] = await Promise.all([boxOf(sortButton!), boxOf(sortMenu)]);

  /*
   * Aligned with its button's start edge, the right one; where there is no room at the left for the menu's width, the
   * flipped fallback puts the menu's left edge on the button's left edge
   */
  expect(Math.min(Math.abs(menu.right - button.right), Math.abs(menu.left - button.left)), 'the sort menu is aligned with its button\'s edge').toBeLessThanOrEqual(1);
  await app.keyboard.press('Escape');
  await expect(sortMenu).toBeHidden();

  const userMenu = await openMenu(app, accountButton!);

  expect(await userMenu.evaluate(element => getComputedStyle(element).direction), 'the user menu is right to left').toBe('rtl');

  // The icon and the title of the last entry of the user menu, which has both
  const { icon, title } = await menuEntries(userMenu).last().evaluate((entry) => {
    const text = document.createTreeWalker(entry, NodeFilter.SHOW_TEXT);
    let node = text.nextNode();

    while (node && !node.textContent?.trim()) {
      node = text.nextNode();
    }

    const range = document.createRange();

    if (node) {
      range.selectNodeContents(node);
    }

    return {
      icon: entry.querySelector('[class*="i-mdi"]')?.getBoundingClientRect().left,
      title: range.getBoundingClientRect().left
    };
  });

  expect(icon, 'the entry has an icon').toBeDefined();
  expect(icon, 'the icon of an entry is at the right of its title').toBeGreaterThan(title);
});
