import { expect, type Page } from '@playwright/test';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models/base-item-dto.js';
import { iconButton, openItem, playButton } from './app.ts';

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
export function fullPlayerButton(page: Page, which: 'close' | 'minimize' | 'previous' | 'playPause' | 'next' | 'queue' | 'subtitles' | 'settings' | 'pictureInPicture' | 'fullscreen') {
  const body = page.locator('body');

  switch (which) {
    case 'close': {
      return iconButton(body, 'close');
    }
    case 'minimize': {
      return iconButton(body, 'chevron-down');
    }
    case 'previous': {
      return iconButton(body, 'skip-previous');
    }
    case 'playPause': {
      return iconButton(body, 'play-circle-outline').or(iconButton(body, 'pause-circle-outline'));
    }
    case 'next': {
      return iconButton(body, 'skip-next');
    }
    case 'queue': {
      return iconButton(body, 'playlist-play');
    }
    case 'subtitles': {
      return iconButton(body, 'closed-caption').or(iconButton(body, 'closed-caption-outline'));
    }
    case 'settings': {
      return iconButton(body, 'cog');
    }
    case 'pictureInPicture': {
      return iconButton(body, 'picture-in-picture-bottom-right');
    }
    case 'fullscreen': {
      return iconButton(body, 'fullscreen').or(iconButton(body, 'fullscreen-exit'));
    }
  }
}
