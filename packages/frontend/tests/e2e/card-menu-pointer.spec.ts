import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { openLibraryCard } from './helpers/library.ts';
import { expectAtPointer, itemMenuEntries, rightClickForMenu, settledBox } from './helpers/pointer-menus.ts';
import { openMenus } from './helpers/menus.ts';

/*
 * A right click on a card opens its menu at the pointer.
 */

test('a right click on a library card opens its menu at the pointer, and a second one closes it where it is', async ({ app, browserName, libraryId, mediaItem }) => {
  const card = await openLibraryCard(app, libraryId('movies'), mediaItem('library-movie-18').Name ?? '');

  // The bars cover the top of the page: the card is brought to the middle of the window
  await card.evaluate((element) => {
    element.scrollIntoView({ block: 'center', behavior: 'instant' });
  });

  // The card's picture, away from its buttons (at the bottom right): a point right of the middle, and one well left of it
  const picture = await settledBox(card.getByRole('link').first());
  const width = picture.right - picture.left;
  const at = (share: number) => ({ x: Math.round(picture.left + (width * share)), y: Math.round(picture.top + ((picture.bottom - picture.top) * 0.25)) });
  const first = at(0.6);
  const second = at(0.1);

  await card.hover();

  const menuBox = await rightClickForMenu(app, first);

  /*
   * Engine deviation: Firefox 162 (https://bugzilla.mozilla.org/show_bug.cgi?id=1993692, accepted by the owner; the note
   * is in JMenu.vue).
   * - Spec: css-anchor-position-1, "Determining the Anchor": the anchor box's position includes transforms.
   * - Observed: Firefox ignores the translate JVirtual places the cards with, so the menu of a card of the library page
   *   opens away from the pointer, where the card would be without it.
   * - Standard signal: the menu's own box against the pointer's place, as for every engine.
   * - Loop: this test, in Firefox.
   * - Removal: when a stable Firefox places the menu at the pointer, this test passes and Playwright reports it as
   *   failed ("expected to fail"), and so does the canary test "Firefox places a popover where its button would be
   *   without the translate of its ancestor" (@engine-canary): delete this annotation.
   */
  test.fail(browserName === 'firefox', 'Firefox ignores the transforms of the anchor\'s ancestors: the menu of a card of the virtual grid opens away from the pointer');
  expectAtPointer(menuBox, first);

  // A second right click, on the card outside the menu, closes it where it is: the menu must not jump as it closes
  expect(second.x, 'the second right click is on the card, left of the menu').toBeLessThan(menuBox.left);

  const menu = openMenus(app);

  await expect(menu).toHaveCount(1);

  const closing = await menu.evaluateHandle((element: HTMLElement) => ({
    // Where the menu is laid out while it is still rendered, until it has gone
    boxes: new Promise<{ x: number; y: number }[]>((resolve) => {
      const boxes: { x: number; y: number }[] = [];
      let closed = false;
      const sample = () => {
        if (element.checkVisibility()) {
          boxes.push({ x: element.offsetLeft, y: element.offsetTop });
        }

        if (closed && !element.checkVisibility()) {
          resolve(boxes);
        } else {
          requestAnimationFrame(sample);
        }
      };

      element.addEventListener('toggle', (event) => {
        closed ||= event.newState === 'closed';
      });
      sample();
    })
  }));
  const before = await menu.evaluate((element: HTMLElement) => ({ x: element.offsetLeft, y: element.offsetTop }));

  await app.mouse.move(second.x, second.y);
  await app.mouse.click(second.x, second.y, { button: 'right' });
  await expect(itemMenuEntries(app).filter({ visible: true }), 'the menu closes').toHaveCount(0);

  const boxes = await closing.evaluate(state => state.boxes);

  expect(boxes.length, 'the menu was rendered').toBeGreaterThan(0);
  expect(boxes.filter(box => box.x !== before.x || box.y !== before.y), 'the frames where the closing menu is not where it was').toEqual([]);
});
