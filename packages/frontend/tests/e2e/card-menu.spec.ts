import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { t } from '@jellyfin-vue/e2e/strings';
import { openCardMenu, openLibraryCard } from './helpers/library.ts';
import { menuButton } from './helpers/app.ts';
import { opened } from './helpers/menus.ts';

/*
 * A card's menu opens above everything else on the library page.
 */

test('a library card\'s menu that reaches the page\'s toolbar is not covered by it', async ({ app, browserName, libraryId, mediaItem }) => {
  const item = mediaItem('library-movie-18');
  const card = await openLibraryCard(app, libraryId('movies'), item.Name ?? '');
  const button = menuButton(card);
  // The library page's bar: the innermost element that holds its Shuffle and Play buttons
  const toolbar = app.getByRole('main').locator('*')
    .filter({ has: app.getByRole('button', { name: t('shuffle'), exact: true }) })
    .filter({ has: app.getByRole('button', { name: t('play'), exact: true }) })
    .last();
  const entries = app.getByRole('listitem').filter({ visible: true });
  const menu = app.getByRole('list').filter({ has: entries.first() });

  // The menu's height, and where its first entry is in it, from a first opening
  await openCardMenu(card);
  await opened(menu);

  const [menuBox, firstEntry] = await Promise.all([menu.boundingBox(), entries.first().boundingBox()]);
  const count = await entries.count();

  if (!menuBox || !firstEntry) {
    throw new Error('The open menu has no box');
  }

  await app.keyboard.press('Escape');
  await expect(entries).toHaveCount(0);

  const bar = await toolbar.boundingBox();

  if (!bar) {
    throw new Error('The library page shows no toolbar');
  }

  /*
   * The situation the bug needs, built from the page's geometry: the menu's button is placed so that the room between
   * the toolbar's bottom edge and the button is smaller than the menu's height, while the window has room for the whole
   * menu above the button. A menu opened above the button, next to it, would have its first entry's centre on the
   * toolbar's middle line. Where the menu opens is the app's choice.
   */
  const firstEntryCentre = firstEntry.y + (firstEntry.height / 2) - menuBox.y;
  const placed = Math.round(bar.y + (bar.height / 2) - firstEntryCentre + menuBox.height);

  await button.evaluate((element, top) => {
    window.scrollBy({ top: element.getBoundingClientRect().top - top, behavior: 'instant' });
  }, placed);
  await openCardMenu(card);
  await opened(menu);
  await expect(entries, 'the menu is open, with all its entries').toHaveCount(count);

  const [buttonBox, toolbarBox] = await Promise.all([button.boundingBox(), toolbar.boundingBox()]);

  if (!buttonBox || !toolbarBox) {
    throw new Error('The menu\'s button or the toolbar has no box');
  }

  expect(buttonBox.y - (toolbarBox.y + toolbarBox.height), 'the room between the toolbar and the menu\'s button, smaller than the menu').toBeLessThan(menuBox.height);
  expect(buttonBox.y, 'the room above the menu\'s button, enough for the whole menu').toBeGreaterThanOrEqual(menuBox.height);

  const covered = await entries.evaluateAll(elements => elements.filter((element) => {
    const box = element.getBoundingClientRect();

    return !element.contains(document.elementFromPoint(box.left + (box.width / 2), box.top + (box.height / 2)));
  }).map(element => element.textContent.trim()));

  /*
   * Engine deviation: Firefox 162 (https://bugzilla.mozilla.org/show_bug.cgi?id=1993692, accepted by the owner; the note
   * is in JMenu.vue).
   * - Spec: css-anchor-position-1, "Determining the Anchor": the anchor box's position includes transforms.
   * - Observed: Firefox ignores the translate JVirtual places the cards with, so the menu of a card of the library page
   *   opens away from the card's button, where the card would be without it (here, above the window): no entry is the
   *   topmost element at its centre.
   * - Standard signal: the entries' own boxes and what the pointer reaches at their centre, as for every engine.
   * - Loop: this test, in Firefox.
   * - Removal: when a stable Firefox places the menu at the button, this test passes and Playwright reports it as
   *   failed ("expected to fail"), and so does the canary test "Firefox places a popover where its button would be
   *   without the translate of its ancestor" (@engine-canary): delete this annotation.
   */
  test.fail(browserName === 'firefox', 'Firefox ignores the transforms of the anchor\'s ancestors: the menu of a card of the virtual grid opens away from its button');
  expect(covered, 'the entries under something else').toEqual([]);
});
