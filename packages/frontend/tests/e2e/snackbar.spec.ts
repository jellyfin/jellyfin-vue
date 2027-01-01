import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { t } from '@jellyfin-vue/e2e/strings';
import { drawn } from './helpers/app.ts';
import { boxOf, overlap, type Box } from './helpers/geometry.ts';
import { openLibraryCard, openCardMenu } from './helpers/library.ts';
import { itemMenuEntries, rightClickForMenu, shownItemMenuBox } from './helpers/pointer-menus.ts';

/*
 * A message shown while a menu is open stays above the menu.
 */

test.describe('on a phone', () => {
  test.use({ viewport: { width: 430, height: 932 } });

  test('a message stays above a menu that opens over it', async ({ app, browserName, context, libraryId, mediaItem }) => {
    // The clipboard's permission, where the browser has one to give: the message shows whatever the answer is
    try {
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    } catch {
      // Not every browser knows these permissions
    }

    const card = await openLibraryCard(app, libraryId('movies'), mediaItem('library-movie-18').Name ?? '');

    // A message: the one that tells the stream's address was copied, or that it could not be
    await openCardMenu(card);

    // With the keyboard: Firefox places the menu of a card away from its button (see below), where the pointer can't reach it
    const copy = itemMenuEntries(app).filter({ hasText: t('copyStreamURL') });

    await copy.focus();
    await app.keyboard.press('Enter');

    const message = app.getByRole('status').filter({ hasText: new RegExp(`${t('clipboardSuccess')}|${t('clipboardUnsupported')}|${t('anErrorHappened')}`) });

    await expect(message).toBeVisible();
    await expect(itemMenuEntries(app).filter({ visible: true })).toHaveCount(0);

    // The message has ended its entrance: it is where it stays. Vuetify's transition classes tell it (WebKit starts the transition a frame late, so that no running animation is not enough)
    await expect.poll(() => message.evaluate((element) => {
      const wrapper = element.closest('.v-snackbar__wrapper') ?? element;

      return [...wrapper.classList].every(name => !name.startsWith('v-snackbar-transition-enter')) && wrapper.getAnimations({ subtree: true }).every(animation => animation.playState !== 'running');
    }), { message: 'the message ends its entrance' }).toBe(true);

    const messageBox = await boxOf(message);

    // The pointer over the message keeps it (Vuetify pauses its countdown while the pointer is over it) for the steps that follow
    await app.mouse.move((messageBox.left + messageBox.right) / 2, (messageBox.top + messageBox.bottom) / 2);

    /*
     * The first point right of the message and inside its band where a card is (a title that the card's width cuts still
     * links to its item beyond it): the menu opens at the pointer, over the message. The page scrolls under the message
     * until a card is there, a step at a time.
     */
    const findPoint = () => app.evaluate(({ right, top, bottom }) => {
      for (let y = Math.round(bottom - 6); y > top + 4; y -= 6) {
        for (let x = Math.round(right + 4); x < innerWidth - 4; x += 4) {
          const hit = document.elementFromPoint(x, y);

          if (hit?.closest('a[href^="#/item/"]') && !hit.closest('button')) {
            return { x, y };
          }
        }
      }
    }, messageBox);
    let point = await findPoint();

    for (let step = 0; step < 12 && !point; step++) {
      await app.mouse.wheel(0, 90);
      await drawn(app);
      point = await findPoint();
    }

    expect(point, 'the page has a card right of the message, inside its band').toBeDefined();

    const menu = await rightClickForMenu(app, point!);

    /*
     * Engine deviation: Firefox 162 (https://bugzilla.mozilla.org/show_bug.cgi?id=1993692, accepted by the owner; the note
     * is in JMenu.vue).
     * - Spec: css-anchor-position-1, "Determining the Anchor": the anchor box's position includes transforms.
     * - Observed: Firefox ignores the translate JVirtual places the cards with, so the menu of a card opens away from the
     *   pointer, and never reaches the message.
     * - Standard signal: the menus' and the message's own boxes, as for every engine.
     * - Loop: this test, in Firefox.
     * - Removal: when a stable Firefox places the menu at the pointer, this test passes and Playwright reports it as
     *   failed ("expected to fail"), and so does the canary test "Firefox places a popover where its button would be
     *   without the translate of its ancestor" (@engine-canary): delete this annotation.
     */
    test.fail(browserName === 'firefox', 'Firefox ignores the transforms of the anchor\'s ancestors: the menu of a card of the virtual grid opens away from the pointer, and never reaches the message');
    expect(overlap(menu, messageBox), 'the menu and the message overlap').toBe(true);

    const shared: Box = {
      left: Math.max(menu.left, messageBox.left),
      top: Math.max(menu.top, messageBox.top),
      right: Math.min(menu.right, messageBox.right),
      bottom: Math.min(menu.bottom, messageBox.bottom)
    };

    expect(await shownItemMenuBox(app), 'the menu is still where it opened').toEqual(menu);
    expect(await message.evaluate((element, at) => element.contains(document.elementFromPoint(at.x, at.y)), { x: (shared.left + shared.right) / 2, y: (shared.top + shared.bottom) / 2 }), 'the message is what the pointer reaches at the middle of the overlap').toBe(true);
  });
});
