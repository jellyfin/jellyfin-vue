import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { t } from '@jellyfin-vue/e2e/strings';
import { navigate, playButton } from './helpers/app.ts';
import { isTopmost } from './helpers/geometry.ts';
import { menuEntries, openMenu } from './helpers/menus.ts';
import { footerButton, playAlbum } from './helpers/music.ts';
import { itemMenuEntries, middleOf, rightClickForMenu } from './helpers/pointer-menus.ts';

/*
 * The menu of a right click opens with its first entry in view and takes clicks, on a short screen and inside a box that
 * clips (a queue's list).
 */

test.describe('on a short screen', () => {
  test.use({ viewport: { width: 1280, height: 390 } });

  test('the menu of a right click opens with its first entry in view', async ({ app, mediaItem }) => {
    await navigate(app, `/musicalbum/${mediaItem('album-track-1').AlbumId}`);
    await expect(playButton(app)).toBeEnabled();
    await rightClickForMenu(app, await middleOf(playButton(app)));

    const first = itemMenuEntries(app).filter({ visible: true }).first();

    // The menu is the popover that scrolls: its list is at the top, and its first entry is what the pointer reaches
    expect(await first.evaluate(entry => entry.closest('[popover]')!.scrollTop), 'the menu is scrolled to its top').toBe(0);
    expect(await isTopmost(first), 'the menu\'s first entry is what the pointer reaches at its centre').toBe(true);
  });
});

test('the menu of a right click on a queue\'s entry is painted and its entries take clicks', async ({ app, context, mediaItem }) => {
  // The clipboard's permission, where the browser has one to give: the message shows whatever the answer is
  try {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  } catch {
    // Not every browser knows these permissions
  }

  await playAlbum(app, mediaItem('album-track-1'));

  const queue = await openMenu(app, footerButton(app, 'queue'));

  // An entry that isn't playing: the queue's list clips the point the menu is anchored to
  await rightClickForMenu(app, await middleOf(menuEntries(queue).filter({ hasText: 'Layout Song 3' })));

  const first = itemMenuEntries(app).filter({ visible: true }).first();

  expect(await isTopmost(first), 'the menu\'s first entry is what the pointer reaches at its centre').toBe(true);
  await itemMenuEntries(app).filter({ hasText: t('copyStreamURL') }).click();

  const message = new RegExp(`${t('clipboardSuccess')}|${t('clipboardUnsupported')}|${t('anErrorHappened')}`);

  await expect(app.getByRole('status').filter({ hasText: message }), 'the click on an entry of the menu reaches it').toBeVisible();
});
