import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { libraryMovieCount } from '@jellyfin-vue/e2e/media';
import { t } from '@jellyfin-vue/e2e/strings';
import { drawn } from './helpers/app.ts';
import { boxOf, overlap } from './helpers/geometry.ts';
import { itemCard, expectCardOpens } from './helpers/library.ts';
import { effectiveOpacity, gripButton, showMiniPlayer, tabTo } from './helpers/mini-player.ts';
import { miniPlayer, miniPlayerButton, playAndScrollToEnd } from './helpers/player.ts';

/*
 * The mini video player can be moved with the keyboard.
 */

for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
  test.describe(`at ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test('the mini player covering the last card of a library page is moved away with the keyboard, and the card can be clicked', async ({ app, libraryId, mediaItem }) => {
      const lastItem = mediaItem(`library-movie-${libraryMovieCount}`);

      await playAndScrollToEnd(app, mediaItem('playable'), libraryId('movies'), lastItem);

      const card = await itemCard(app, lastItem.Name ?? '');
      const player = miniPlayer(app);

      await expect(card).toBeVisible();
      await app.mouse.move(1, 1);

      const playerBox = await boxOf(player);
      const cardBox = await boxOf(card);

      expect(overlap(playerBox, cardBox), 'the mini player covers the last card, at its default place').toBe(true);

      // The button that moves the player, which has the keyboard focus to do it
      await app.getByRole('button', { name: t('moveVideoPlayer'), exact: true }).focus();

      // One press moves it by a step, which the first one measures; then it moves up as far as the card needs
      await app.keyboard.press('ArrowUp');
      await drawn(app);

      const step = playerBox.top - (await boxOf(player)).top;

      expect(step, 'an arrow key moves the player').toBeGreaterThan(0);

      for (let presses = Math.ceil((playerBox.bottom - cardBox.top) / step) - 1; presses > 0; presses--) {
        await app.keyboard.press('ArrowUp');
      }

      await drawn(app);
      await app.mouse.move(1, 1);

      expect(overlap(await boxOf(player), await boxOf(card)), 'the moved player no longer covers the card').toBe(false);

      await expectCardOpens(app, card, lastItem);
    });
  });
}

test('the grip shows only while it has the keyboard focus, and the controls show while one of them has it', async ({ app, libraryId, mediaItem }) => {
  await showMiniPlayer(app, mediaItem('playable'), libraryId('movies'));

  const grip = gripButton(app);
  const expand = miniPlayerButton(app, 'expand');

  await expect(grip).toBeAttached();
  await expect.poll(async () => await effectiveOpacity(grip), { message: 'the grip is not shown before it has the focus' }).toBe(0);
  await expect.poll(async () => await effectiveOpacity(expand), { message: 'the controls are not shown before one has the focus' }).toBe(0);

  await tabTo(app, grip);
  await expect.poll(async () => await effectiveOpacity(grip), { message: 'the grip is shown with the keyboard focus' }).toBe(1);
  await expect.poll(async () => await effectiveOpacity(expand), { message: 'the controls are shown while the grip has the keyboard focus' }).toBe(1);

  await app.keyboard.press('Tab');
  await expect(expand, 'Tab moves on to the next control').toBeFocused();
  await expect.poll(async () => await effectiveOpacity(expand), { message: 'the controls stay shown while another control has the keyboard focus' }).toBe(1);
  await expect.poll(async () => await effectiveOpacity(grip), { message: 'the grip is hidden again once it loses the focus' }).toBe(0);
});
