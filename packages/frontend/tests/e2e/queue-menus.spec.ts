import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { libraryMovieCount } from '@jellyfin-vue/e2e/media';
import { t } from '@jellyfin-vue/e2e/strings';
import { drawn, menuButton } from './helpers/app.ts';
import { boxOf, isTopmost } from './helpers/geometry.ts';
import { libraryToolbar } from './helpers/library.ts';
import { menuEntries, openMenu, openMenus, opened } from './helpers/menus.ts';
import { footer, footerButton, playAlbum } from './helpers/music.ts';
import { fullPlayerButton } from './helpers/player.ts';

/*
 * The queue is a menu that holds other menus: the item menus of its entries.
 */

test('an item menu opened from a queue entry stays open with the queue, acts only for itself, and one that opens a dialog closes both', async ({ app, mediaItem }) => {
  await playAlbum(app, mediaItem('album-track-1'));

  const queue = await openMenu(app, footerButton(app, 'queue'));
  const playing = footer(app).getByText(/^Layout Song \d$/);
  const title = await playing.textContent();

  // An entry that isn't playing: the playing one hides its buttons
  const entry = menuEntries(queue).filter({ hasText: 'Layout Song 3' });

  await entry.hover();
  await menuButton(entry).click();

  const itemMenu = openMenus(app).filter({ hasText: t('copyStreamURL') });

  await expect(itemMenu, 'the entry\'s item menu is open').toHaveCount(1);
  await opened(itemMenu);
  await expect(openMenus(app), 'the queue is open with it').toHaveCount(2);
  await expect(queue).toBeVisible();

  // An entry of the item menu that opens no dialog closes the item menu only, and the entry of the queue doesn't run
  await menuEntries(itemMenu).filter({ hasText: t('copyStreamURL') }).click();
  await expect(itemMenu, 'the item menu closes').toBeHidden();
  await expect(queue, 'the queue stays open').toBeVisible();
  await expect(playing, 'the playing track is the same: the click did not reach the queue\'s entry').toHaveText(title ?? '');

  // An entry that opens a dialog closes the queue too, so the dialog is not under anything
  await entry.hover();
  await menuButton(entry).click();
  await expect(itemMenu).toHaveCount(1);
  await opened(itemMenu);
  await menuEntries(itemMenu).filter({ hasText: t('mediaInfo') }).click();

  const dialog = app.getByRole('dialog');

  await expect(dialog).toBeVisible();
  await expect(openMenus(app), 'both menus are closed').toHaveCount(0);
  await drawn(app);

  const topmost = await Promise.all([
    isTopmost(dialog),
    isTopmost(dialog, { inset: 'topLeft', by: 6 }),
    isTopmost(dialog, { inset: 'topRight', by: 6 }),
    isTopmost(dialog, { inset: 'bottomLeft', by: 6 }),
    isTopmost(dialog, { inset: 'bottomRight', by: 6 })
  ]);

  expect(topmost, 'the dialog is the topmost element at its centre and near its corners').toEqual([true, true, true, true, true]);
});

test('a long queue stays inside the window, next to its button, and scrolls', async ({ app, libraryId }) => {
  // The library's Play queues all its movies: more entries than the window holds
  await app.goto(`/#/library/${libraryId('movies')}`);
  await libraryToolbar(app).getByRole('button', { name: t('play'), exact: true }).click();
  await app.waitForURL(url => url.hash.startsWith('#/playback/video'));

  // The player's controls show while the pointer moves over the video
  await app.mouse.move(640, 360);

  const button = fullPlayerButton(app, 'queue');
  const queue = await openMenu(app, button);
  const entries = menuEntries(queue);

  // Movies only: the library holds the 34 of the filling, the playable one and the subtitled one
  expect(await entries.count(), 'the queue lists more entries than the window shows').toBeGreaterThan(libraryMovieCount / 2);

  const [menuBox, buttonBox] = await Promise.all([boxOf(queue), boxOf(button)]);
  const viewport = app.viewportSize()!;

  expect(menuBox.top, 'the menu starts inside the window').toBeGreaterThanOrEqual(0);
  expect(menuBox.bottom, 'the menu ends inside the window').toBeLessThanOrEqual(viewport.height);
  expect(menuBox.left, 'the menu starts inside the window at its side').toBeGreaterThanOrEqual(0);
  expect(menuBox.right, 'the menu ends inside the window at its side').toBeLessThanOrEqual(viewport.width);
  expect(Math.min(Math.abs(menuBox.bottom - buttonBox.top), Math.abs(menuBox.top - buttonBox.bottom)), 'the menu is next to its button').toBeLessThanOrEqual(1);

  // It scrolls: its last entry is beyond what the menu shows, and comes into view when scrolled to
  const last = entries.last();

  expect((await boxOf(last)).top, 'the last entry is below what the menu shows').toBeGreaterThanOrEqual(menuBox.bottom);
  await last.scrollIntoViewIfNeeded();
  await opened(queue);

  const lastBox = await boxOf(last);

  expect(lastBox.bottom, 'the last entry, scrolled to, is inside the menu').toBeLessThanOrEqual(menuBox.bottom + 1);
  expect(await isTopmost(last), 'the last entry is the topmost element at its centre').toBe(true);
});
