import { expect, type Page } from '@playwright/test';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models/base-item-dto.js';
import { iconButton, navigate, openItem, playButton } from './app.ts';

/**
 * Plays an item from its page and waits until the full-page video player shows its video
 * @param page - A page of the app
 * @param item - The movie, as the server lists it
 */
export async function playMovie(page: Page, item: BaseItemDto) {
  await openItem(page, item);
  await playButton(page).click();
  await page.waitForURL(url => url.hash.startsWith('#/playback/video'));
  await expect(page.locator('video')).toBeAttached();
}

/**
 * A button of the full-page video player. Known gap: they have no accessible name yet, so they are found by their icon
 * @param page - A page of the app on the full-page video player
 * @param which - The control wanted, by what it does
 */
export function fullPlayerButton(page: Page, which: 'minimize' | 'queue' | 'pictureInPicture') {
  const body = page.locator('body');

  switch (which) {
    case 'minimize': {
      return iconButton(body, 'chevron-down');
    }
    case 'queue': {
      return iconButton(body, 'playlist-play');
    }
    case 'pictureInPicture': {
      return iconButton(body, 'picture-in-picture-bottom-right');
    }
  }
}

/**
 * The mini video player: the innermost element that holds the video and its buttons (the controls)
 * @param page - A page of the app
 */
export function miniPlayer(page: Page) {
  return page.locator('div').filter({ has: page.locator('video') }).filter({ has: page.getByRole('button') }).last();
}

/**
 * A button of the mini video player that has no accessible name yet, found by its icon. The ones that have one (the grip
 * that moves the player, the picture-in-picture button) are found by it
 * @param page - A page of the app
 * @param which - The control wanted, by what it does
 */
export function miniPlayerButton(page: Page, which: 'expand' | 'playPause') {
  const player = miniPlayer(page);

  switch (which) {
    case 'expand': {
      return iconButton(player, 'arrow-expand-all');
    }
    case 'playPause': {
      return iconButton(player, 'play').or(iconButton(player, 'pause'));
    }
  }
}

/**
 * Scrolls the page to its very end. A virtual list grows as the scrolling draws the rows it reaches, so the page is at its
 * end once scrolling to the end leaves it the same size
 * @param page - A page of the app
 */
export async function scrollToEnd(page: Page) {
  let previousHeight: number | undefined;

  await expect.poll(async () => {
    const height = await page.evaluate(() => {
      const scroller = document.scrollingElement!;

      scroller.scrollTo({ top: scroller.scrollHeight, behavior: 'instant' });

      return Math.abs(scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop) < 1 ? scroller.scrollHeight : undefined;
    });
    const ended = height !== undefined && height === previousHeight;

    previousHeight = height;

    return ended;
  }, { message: 'the page is scrolled to its end' }).toBe(true);
}

/**
 * Plays a movie from its page, goes to a library page (as the app's own links do, so the video goes on in the mini player)
 * and scrolls it to its very end
 * @param page - A page of the app
 * @param playable - The movie to play, as the server lists it
 * @param libraryId - The library's id, as the server gives it
 * @param last - The library's last item (by its place in the page), which the page has drawn once it is at its end
 */
export async function playAndScrollToEnd(page: Page, playable: BaseItemDto, libraryId: string, last: BaseItemDto) {
  await playMovie(page, playable);
  await navigate(page, `/library/${libraryId}`);
  await expect(page.getByRole('main').getByRole('link').filter({ hasNot: page.getByRole('img') }).first()).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: last.Name ?? '' }).first()).toBeAttached();
  await scrollToEnd(page);
}
