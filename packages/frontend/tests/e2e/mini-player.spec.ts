import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { libraryMovieCount } from '@jellyfin-vue/e2e/media';
import { drawn } from './helpers/app.ts';
import { boxOf, overlap } from './helpers/geometry.ts';
import { itemCard, expectCardOpens } from './helpers/library.ts';
import { miniPlayer, playAndScrollToEnd } from './helpers/player.ts';

/*
 * The mini video player can be moved away from what it covers at the end of a library page.
 */

for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
  test.describe(`at ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test('the mini player covering the last card of a library page is moved away with the pointer, and the card can be clicked', async ({ app, libraryId, mediaItem }) => {
      const lastItem = mediaItem(`library-movie-${libraryMovieCount}`);

      await playAndScrollToEnd(app, mediaItem('playable'), libraryId('movies'), lastItem);

      const card = await itemCard(app, lastItem.Name ?? '');
      const player = miniPlayer(app);

      await expect(card).toBeVisible();
      await app.mouse.move(1, 1);

      const playerBox = await boxOf(player);
      const cardBox = await boxOf(card);

      expect(overlap(playerBox, cardBox), 'the mini player covers the last card, at its default place').toBe(true);

      // From a point of the player that is no button: its bottom left corner, away from the controls
      const from = { x: playerBox.left + 16, y: playerBox.bottom - 16 };

      await app.mouse.move(from.x, from.y);
      await app.mouse.down();
      // To the window's top left corner
      await app.mouse.move(from.x - playerBox.left, from.y - playerBox.top, { steps: 10 });
      await app.mouse.up();
      await drawn(app);
      await app.mouse.move(1, 1);

      expect(overlap(await boxOf(player), await boxOf(card)), 'the moved player no longer covers the card').toBe(false);

      await expectCardOpens(app, card, lastItem);
    });
  });
}
