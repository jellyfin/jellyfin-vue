import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { t } from '@jellyfin-vue/e2e/strings';
import { drawn } from './helpers/app.ts';
import { openLibraryCard, toolbarButton } from './helpers/library.ts';
import { menuEntries, menuOf, opened } from './helpers/menus.ts';
import { watchClosing } from './helpers/toggles.ts';

/*
 * A menu's button opens its menu with the arrow keys, as WAI-ARIA's menu button pattern says.
 */

test('the arrow keys on a menu\'s button open it at its first or last entry, and Escape closes it and gives the focus back', async ({ app, libraryId, mediaItem }) => {
  await openLibraryCard(app, libraryId('movies'), mediaItem('library-movie-1').Name ?? '');

  const button = toolbarButton(app, 'sort');
  const menu = await menuOf(app, button);
  const entries = menuEntries(menu);

  // The order of the sort menu's entries is the app's: the first one is the default sort
  const first = entries.filter({ hasText: t('name') }).first();
  const second = entries.filter({ hasText: t('rating') }).first();

  await expect(button, 'the sort button is named after the default sort').toHaveAccessibleName(t('sortByType', { type: t('name') }));
  await button.focus();

  const scrolled = () => app.evaluate(() => window.scrollY);

  await app.keyboard.press('ArrowDown');
  await expect(menu).toBeVisible();
  await opened(menu);
  await expect(first, 'ArrowDown opens the menu with the focus on its first entry').toBeFocused();

  await app.keyboard.press('ArrowDown');
  await expect(second, 'ArrowDown in the open menu moves the focus to the next entry').toBeFocused();

  const closed = await watchClosing(menu);

  await app.keyboard.press('Escape');
  await closed();
  await expect(menu).toBeHidden();
  await expect(button, 'Escape gives the focus back to the button').toBeFocused();

  await app.keyboard.press('ArrowUp');
  await expect(menu).toBeVisible();
  await opened(menu);
  await expect(entries.last(), 'ArrowUp opens the menu with the focus on its last entry').toBeFocused();

  await drawn(app);
  expect(await scrolled(), 'the keys never scrolled the page').toBe(0);
});
