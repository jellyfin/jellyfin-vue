import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { drawn } from './helpers/app.ts';
import { cardButton, openLibraryCard } from './helpers/library.ts';

/*
 * A menu renders its entries only when it opens: a page full of menus (a library's cards have one each) stays light.
 */

test('menus render their entries only when they open', async ({ app, libraryId, mediaItem }) => {
  const card = await openLibraryCard(app, libraryId('movies'), mediaItem('library-movie-7').Name ?? '');
  // The menus' popovers, not the tooltips' (which are popovers too)
  const menus = app.locator('[popover]:not([role="tooltip"])');
  // Found by their roles in the markup, not by what is accessible: a closed menu is hidden, and so are its entries
  const entry = ':is(li, [role="listitem"], [role="option"], [role="menuitem"])';
  const entries = menus.locator(entry);
  const button = cardButton(card, 'menu');

  expect(await menus.count(), 'the page has menus (its toolbar, its app bar, its cards)').toBeGreaterThan(0);
  await expect(entries, 'no menu has any entry before anything happens').toHaveCount(0);

  await card.hover();
  await button.hover();
  await expect(button, 'the pointer is over the card\'s menu button').toBeVisible();
  await drawn(app);
  await expect(entries, 'no menu has any entry when the pointer is over a card\'s button').toHaveCount(0);

  await button.click();
  await expect(entries.first(), 'the card\'s menu renders its entries when it opens').toBeVisible();
  await expect(menus.filter({ has: app.locator(entry) }), 'only that menu does').toHaveCount(1);
});
