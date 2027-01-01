import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { t } from '@jellyfin-vue/e2e/strings';
import { menuButton, navigate } from './helpers/app.ts';
import { menuEntries, openMenu, openMenus, opened } from './helpers/menus.ts';
import { footerButton, playAlbum } from './helpers/music.ts';
import { fullPlayerButton, playMovie } from './helpers/player.ts';

/*
 * A menu that closes gives the focus back to the button that opened it.
 */

test('Escape on a home carousel card\'s menu, opened with the pointer, gives the focus back to its button', async ({ app }) => {
  await navigate(app, '/');

  // The innermost element that holds the heading of the latest movies and the menu buttons of their cards (a carousel)
  const main = app.getByRole('main');
  const carousel = main.locator('*')
    .filter({ has: app.getByText(t('latestLibrary', { libraryName: 'Movies' }), { exact: true }) })
    .filter({ has: app.locator('button[aria-haspopup="menu"]') })
    .last();
  // The first card's menu button that the page shows: the carousel keeps its cards' buttons for all its slides
  const button = menuButton(carousel).locator('visible=true').first();
  // Found by what it shows, whichever menu system the page has: a menu's entries are list items that show
  const entry = app.getByRole('listitem').filter({ hasText: t('mediaInfo') });

  await expect(button).toBeAttached();
  await button.scrollIntoViewIfNeeded();
  await button.hover();
  await button.click();
  await expect(entry, 'the card\'s menu is open').toBeVisible();
  await app.keyboard.press('Escape');
  await expect(entry, 'the menu closes').toBeHidden();
  await expect(button, 'the focus is on the button that opened the menu').toBeFocused();
});

test('nested menus give the focus back one step at a time', async ({ app, mediaItem }) => {
  await playAlbum(app, mediaItem('album-track-1'));

  const queueButton = footerButton(app, 'queue');
  const queue = await openMenu(app, queueButton);
  const entry = menuEntries(queue).filter({ hasText: 'Layout Song 3' });
  const entryButton = menuButton(entry);

  await entry.hover();
  await entryButton.click();

  const itemMenu = openMenus(app).filter({ hasText: t('copyStreamURL') });

  await expect(itemMenu).toHaveCount(1);
  await opened(itemMenu);
  await app.keyboard.press('Escape');
  await expect(itemMenu, 'the entry\'s menu closes').toBeHidden();
  await expect(queue, 'the queue stays open').toBeVisible();
  await expect(entryButton, 'the focus is back on the entry\'s button').toBeFocused();

  await app.keyboard.press('Escape');
  await expect(queue, 'the queue closes').toBeHidden();
  await expect(queueButton, 'the focus is back on the queue\'s button').toBeFocused();
});

test('entering fullscreen closes the player\'s queue menu and gives the focus back to its button', async ({ app, mediaItem }) => {
  await playMovie(app, mediaItem('playable'));

  // The player's controls show while the pointer moves over the video
  await app.mouse.move(640, 360);

  const button = fullPlayerButton(app, 'queue');
  const queue = await openMenu(app, button);

  // Judged once the browser has entered fullscreen, from states the controls' timer doesn't race (it only fades the controls)
  const entered = app.evaluate(() => new Promise((resolve) => {
    document.addEventListener('fullscreenchange', resolve, { once: true });
  }));

  await app.keyboard.press('f');
  await entered;
  await expect(queue, 'the menu closes when the browser hides it for fullscreen').toBeHidden();
  await expect(button, 'the focus is back on the queue button').toBeFocused();
  await expect(button, 'the button says the menu is closed').toHaveAttribute('aria-expanded', 'false');
});
