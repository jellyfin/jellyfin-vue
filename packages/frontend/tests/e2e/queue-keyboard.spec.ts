import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { opened } from './helpers/menus.ts';
import { footerButton, playAlbum } from './helpers/music.ts';

/*
 * The queue can be used with the keyboard.
 */

test('opened from the keyboard, the queue puts the focus on its entries, and the arrow keys move through them', async ({ app, mediaItem }) => {
  await playAlbum(app, mediaItem('album-track-1'));

  const queueButton = footerButton(app, 'queue');

  await queueButton.focus();
  await app.keyboard.press('Enter');

  /*
   * The entries of the tracks in the queue (its first entry describes where it plays from). They are found by what they
   * show, not through the queue's invoker, so that the test judges the focus and nothing else about the menu
   */
  const tracks = app.getByRole('listitem').filter({ hasText: 'Layout Song' });

  await expect(tracks.first()).toBeVisible();
  await opened(tracks.first());

  // The entry of a track that holds the focus, if any
  const focused = tracks.and(app.locator(':focus-within'));

  await expect(focused, 'the focus is on an entry of the queue').toHaveCount(1);

  const first = await focused.textContent();

  // Twice: the first one may stop at the entry's own buttons
  await app.keyboard.press('ArrowDown');
  await app.keyboard.press('ArrowDown');
  await expect(focused, 'the focus is on an entry of the queue after the arrow keys').toHaveCount(1);
  expect(await focused.textContent(), 'the arrow key moved the focus to another entry').not.toBe(first);
});
