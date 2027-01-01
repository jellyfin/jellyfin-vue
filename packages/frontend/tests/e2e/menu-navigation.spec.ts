import type { Page } from '@playwright/test';
import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { drawn, navigate, userButton } from './helpers/app.ts';
import { libraryToolbar, openCardMenu, openLibraryCard, toolbarButton } from './helpers/library.ts';
import { menuOf, opened, openMenu } from './helpers/menus.ts';
import { watchClosing } from './helpers/toggles.ts';
import { showRunningTask } from './helpers/tasks.ts';

/*
 * What a menu does when the page moves under it: the browser's Back button and a scroll of the page.
 */

/**
 * Starts waiting, in the page, for the next navigation and what the app did with it
 * @param app - A page of the app
 */
function nextNavigation(app: Page) {
  return app.evaluate(() => new Promise<{ type: string; cancelled: boolean; hash: string }>((resolve) => {
    // The app's own listener, older than this one, has already run when this one does: it may have cancelled the navigation
    navigation.addEventListener('navigate', (event) => {
      resolve({ type: event.navigationType, cancelled: event.defaultPrevented, hash: new URL(event.destination.url).hash });
    }, { once: true });
    history.back();
  }));
}

test('Back with a menu open only closes it, and the page stays where it is', async ({ app, libraryId, mediaItem }) => {
  const name = mediaItem('library-movie-1').Name ?? '';
  const library = `/library/${libraryId('movies')}`;

  /*
   * Entries that pushed the page to the library, and back to the home page, and again to the library: the page Back goes to
   * was pushed by a link, not the one the app was loaded at
   */
  await openLibraryCard(app, libraryId('movies'), name);
  await navigate(app, '/');
  await expect(libraryToolbar(app)).toBeHidden();
  await openLibraryCard(app, libraryId('movies'), name);

  const menu = await openMenu(app, toolbarButton(app, 'sort'));
  const hash = await app.evaluate(() => location.hash);

  expect(hash, 'the page is the library').toBe(`#${library}`);

  const back = await nextNavigation(app);

  expect(back.type, 'the browser went back').toBe('traverse');
  await expect(menu).toBeHidden();
  await drawn(app);
  expect(await app.evaluate(() => location.hash), 'the page stayed at the library').toBe(hash);
  expect(back.cancelled, 'the page cancelled the Back that closed the menu').toBe(true);
});

test('Back with the running tasks\' menu open goes back, and the menu stays open', async ({ app, mediaItem }) => {
  const { button } = await showRunningTask(app, mediaItem('playable'));
  const menu = await openMenu(app, button);

  await expect(menu).toBeVisible();

  const back = await nextNavigation(app);

  expect(back.type, 'the browser went back').toBe('traverse');
  await expect(app).toHaveURL(url => url.hash === back.hash);
  await drawn(app);
  await expect(menu, 'the menu of the running tasks is still open').toBeVisible();
  expect(back.cancelled, 'the page did not cancel the Back').toBe(false);
});

test('scrolling the page closes a card\'s menu but not the app bar\'s', async ({ app, libraryId, mediaItem }) => {
  const card = await openLibraryCard(app, libraryId('movies'), mediaItem('library-movie-1').Name ?? '');
  const scroll = () => app.evaluate(() => new Promise<void>((resolve) => {
    addEventListener('scroll', () => resolve(), { once: true });
    window.scrollBy({ top: 200, behavior: 'instant' });
  }));
  const userMenu = await openMenu(app, userButton(app));

  await scroll();
  await drawn(app);
  await expect(userMenu, 'the user menu stays open when the page scrolls').toBeVisible();
  await app.keyboard.press('Escape');
  await expect(userMenu).toBeHidden();

  await openCardMenu(card);

  const cardMenu = await menuOf(app, card.locator('button[aria-haspopup="menu"]'));

  await expect(cardMenu).toBeVisible();
  await opened(cardMenu);

  const closed = await watchClosing(cardMenu);

  await scroll();
  await closed();
  await expect(cardMenu, 'the card\'s menu closes when the page scrolls').toBeHidden();
});
