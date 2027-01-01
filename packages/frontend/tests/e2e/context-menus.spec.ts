import type { Page } from '@playwright/test';
import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { isTopmost } from './helpers/geometry.ts';
import { navigate, openItem, playButton } from './helpers/app.ts';
import { footerButton, playAlbum } from './helpers/music.ts';
import { expectAtPointer, itemMenuEntries, middleOf, rightClickForMenu } from './helpers/pointer-menus.ts';

/*
 * A right click on what belongs to an item opens the item's menu at the pointer: the rows of an album's tracks, the Play
 * buttons of the item pages and the audio footer.
 */

/**
 * Checks what the menu of a right click has to be: inside the window, at the pointer, and usable (its first entry is what the
 * pointer reaches at its centre)
 */
async function expectUsableAtPointer(page: Page, menu: Awaited<ReturnType<typeof rightClickForMenu>>, pointer: { x: number; y: number }) {
  const { width, height } = page.viewportSize()!;

  expect(menu.left, 'the menu starts inside the window').toBeGreaterThanOrEqual(0);
  expect(menu.top, 'the menu starts inside the window').toBeGreaterThanOrEqual(0);
  expect(menu.right, 'the menu ends inside the window').toBeLessThanOrEqual(width);
  expect(menu.bottom, 'the menu ends inside the window').toBeLessThanOrEqual(height);
  expect(await isTopmost(itemMenuEntries(page).filter({ visible: true }).first()), 'the menu\'s first entry is what the pointer reaches at its centre').toBe(true);
  expectAtPointer(menu, pointer);
}

test('a right click on a track of an album opens the item menu at the pointer', async ({ app, mediaItem }) => {
  await navigate(app, `/musicalbum/${mediaItem('album-track-1').AlbumId}`);

  // The cell of the track's title
  const cell = app.getByRole('row').filter({ hasText: 'Layout Song 2' }).getByRole('cell').nth(2);

  await expect(cell).toBeVisible();

  const pointer = await middleOf(cell);

  await expectUsableAtPointer(app, await rightClickForMenu(app, pointer), pointer);
});

test('a right click on the Play button of an album opens the item menu at the pointer', async ({ app, mediaItem }) => {
  await navigate(app, `/musicalbum/${mediaItem('album-track-1').AlbumId}`);
  await expect(playButton(app)).toBeEnabled();

  const pointer = await middleOf(playButton(app));

  await expectUsableAtPointer(app, await rightClickForMenu(app, pointer), pointer);
});

test('a right click on the Play button of a movie opens the item menu at the pointer', async ({ app, mediaItem }) => {
  await openItem(app, mediaItem('playable'));

  const pointer = await middleOf(playButton(app));

  await expectUsableAtPointer(app, await rightClickForMenu(app, pointer), pointer);
});

test('a right click on the audio footer\'s like button opens the item menu at the pointer', async ({ app, mediaItem }) => {
  await playAlbum(app, mediaItem('album-track-1'));

  const pointer = await middleOf(footerButton(app, 'like'));

  await expectUsableAtPointer(app, await rightClickForMenu(app, pointer), pointer);
});
