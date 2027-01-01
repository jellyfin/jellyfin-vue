import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { languageButton } from './helpers/language.ts';
import { footerButton, playAlbum } from './helpers/music.ts';
import { openMenu } from './helpers/menus.ts';
import { expectLastEntryReachable, expectMenuPlaced } from './helpers/placement.ts';

/*
 * A menu opens on the side of its button with the most room, keeps its margin from the window's edges, and shows every entry.
 */

for (const viewport of [{ width: 1280, height: 480 }, { width: 844, height: 390 }]) {
  test.describe(`on a short screen, ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test('the language menu of the server pages is placed by the room around its button, and all its entries can be reached', async ({ page }) => {
      await page.goto('/');

      const button = languageButton(page);

      await expect(button).toBeVisible();

      const menu = await openMenu(page, button);

      await expectMenuPlaced(page, button, menu);
      await expectLastEntryReachable(menu);
    });
  });
}

test.describe('with the audio footer', () => {
  test.use({ viewport: { width: 960, height: 720 } });

  test('the footer\'s item menu is placed by the room around its button', async ({ app, mediaItem }) => {
    await playAlbum(app, mediaItem('album-track-1'));

    const button = footerButton(app, 'menu');
    const menu = await openMenu(app, button);

    await expectMenuPlaced(app, button, menu);
    await expectLastEntryReachable(menu);
  });
});
