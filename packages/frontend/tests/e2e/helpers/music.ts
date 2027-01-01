import { expect, type Page } from '@playwright/test';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models/base-item-dto.js';
import { iconButton, navigate, playButton } from './app.ts';

/**
 * The audio footer, shown from 960 px while music plays or is paused
 * @param page - A page of the app
 */
export const footer = (page: Page) => page.locator('footer');

/**
 * A button of the audio footer. Known gap: they have no accessible name yet, so they are found by their icon (the item menu's
 * is the one with three dots)
 * @param page - A page of the app
 * @param which - The control wanted, by what it does
 */
export function footerButton(page: Page, which: 'queue' | 'like' | 'menu' | 'playPause' | 'previous' | 'next' | 'fullscreen') {
  const scope = footer(page);

  switch (which) {
    case 'queue': {
      return iconButton(scope, 'playlist-play');
    }
    case 'like': {
      return iconButton(scope, 'heart').or(iconButton(scope, 'heart-outline'));
    }
    case 'menu': {
      return iconButton(scope, 'dots-vertical');
    }
    case 'playPause': {
      return iconButton(scope, 'play-circle-outline').or(iconButton(scope, 'pause-circle-outline'));
    }
    case 'previous': {
      return iconButton(scope, 'skip-previous');
    }
    case 'next': {
      return iconButton(scope, 'skip-next');
    }
    case 'fullscreen': {
      // A link to the full-page player
      return scope.getByRole('link').filter({ has: page.locator('[class~="i-mdi:fullscreen"]') });
    }
  }
}

/**
 * Plays the album from its page, and pauses it once the audio footer shows: a paused album keeps the footer and doesn't
 * move the page's state on while a test looks at it
 * @param page - A page of the app, at least 960 px wide
 * @param track - A track of the album, as the server lists it
 */
export async function playAlbum(page: Page, track: BaseItemDto) {
  if (!track.AlbumId) {
    throw new Error('The item is a track of no album');
  }

  await navigate(page, `/musicalbum/${track.AlbumId}`);
  await expect(page.getByRole('heading', { level: 1, name: track.Album ?? '', exact: true })).toBeVisible();
  await expect(playButton(page)).toBeEnabled();
  await playButton(page).click();
  await expect(footerButton(page, 'queue')).toBeVisible();

  const pause = iconButton(footer(page), 'pause-circle-outline');

  await expect(pause).toBeVisible();
  await pause.click();
  await expect(iconButton(footer(page), 'play-circle-outline')).toBeVisible();
}
