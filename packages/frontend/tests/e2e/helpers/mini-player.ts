import { expect, type Locator, type Page } from '@playwright/test';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models/base-item-dto.js';
import { t } from '@jellyfin-vue/e2e/strings';
import { drawn, iconButton, navigate } from './app.ts';
import { boxOf, type Box } from './geometry.ts';
import { miniPlayer, playMovie } from './player.ts';

/**
 * Plays a movie from its page, goes to a library page (as the app's own links do, so the video goes on in the mini player)
 * and waits until the mini player shows the playing video
 * @param page - A page of the app
 * @param playable - The movie to play, as the server lists it
 * @param libraryId - The library's id, as the server gives it
 */
export async function showMiniPlayer(page: Page, playable: BaseItemDto, libraryId: string) {
  await playMovie(page, playable);
  await navigate(page, `/library/${libraryId}`);
  await expect(page.getByRole('main').getByRole('link').filter({ hasNot: page.getByRole('img') }).first()).toBeVisible();

  const player = miniPlayer(page);

  await expect(player).toBeVisible();
  await expect.poll(async () => await player.locator('video').evaluate((video: HTMLVideoElement) => !video.paused && video.currentTime > 0), { message: 'the video plays in the mini player' }).toBe(true);
  await page.mouse.move(1, 1);

  return player;
}

/**
 * The area fixed elements are placed in: the viewport without its scrollbars and their gutters (what a fixed element with
 * all its insets at 0 covers), in the window's coordinates
 * @param page - A page of the app
 */
export async function fixedArea(page: Page): Promise<Box> {
  return await page.evaluate(() => {
    const probe = document.createElement('div');

    probe.style.cssText = 'position:fixed;inset:0;pointer-events:none;visibility:hidden';
    document.body.append(probe);

    const { left, top, right, bottom } = probe.getBoundingClientRect();

    probe.remove();

    return { left, top, right, bottom };
  });
}

/**
 * The distance from each edge of a box to the same edge of the area that should hold it: none is negative while it is inside
 * @param box - The box that should be inside
 * @param area - The area that should hold the box
 */
export const gapsInside = (box: Box, area: Box) => ({
  left: box.left - area.left,
  top: box.top - area.top,
  right: area.right - box.right,
  bottom: area.bottom - box.bottom
});

/**
 * The box of something once it has stopped moving and changing size: the same in two consecutive frames. While it has no
 * box (it is not shown yet, or not any more), it goes on waiting.
 * @param locator - The element
 */
export async function settledBox(locator: Locator) {
  let previous: string | undefined;

  await expect.poll(async () => {
    const box = await locator.boundingBox();
    const state = JSON.stringify(box);
    const settled = box !== null && state === previous;

    await drawn(locator.page());
    previous = state;

    return settled;
  }, { message: 'the element stops moving' }).toBe(true);

  return await boxOf(locator);
}

/**
 * A point of the player that is no button, away from the controls and from the corner of the browser's resize handle: its
 * bottom left part, where a press drags it
 * @param box - The player's box
 */
export const freePoint = (box: Box) => ({ x: box.left + 16, y: box.bottom - 16 });

/**
 * Drags with the pointer the way a user does: it moves in first, then presses, moves in steps and releases
 * @param page - A page of the app
 * @param from - Where to press
 * @param to - Where to release
 */
export async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x - 20, from.y);
  await page.mouse.move(from.x, from.y, { steps: 5 });
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 15 });
  await page.mouse.up();
}

/**
 * Moves the pointer over the player, once it has settled, and checks that it offers its resize handle (`resize` is not
 * none): the browser may keep what it hovered while the page still settles, so the pointer goes out and in again
 * @param page - A page of the app
 * @param player - The mini player, whose box the pointer goes over
 * @param at - Where over the player, as fractions of its box
 */
export async function hoverPlayer(page: Page, player: Locator, at?: { x: number; y: number }) {
  const place = at ?? { x: 0.25, y: 0.8 };
  const box = await settledBox(player);
  const point = { x: box.left + ((box.right - box.left) * place.x), y: box.top + ((box.bottom - box.top) * place.y) };

  await page.mouse.move(1, 1);
  await page.mouse.move(point.x - 30, point.y - 10, { steps: 2 });
  await page.mouse.move(point.x, point.y, { steps: 3 });
  await drawn(page);

  expect(await player.evaluate(element => getComputedStyle(element).resize), 'the player offers its resize handle while the pointer is over it').toBe('horizontal');
}

/**
 * How visible an element is to the user: the product of its opacity and its ancestors'
 * @param locator - The element
 */
export async function effectiveOpacity(locator: Locator) {
  return await locator.evaluate((element) => {
    let opacity = 1;

    for (let current: Element | null = element; current; current = current.parentElement) {
      opacity *= Number(getComputedStyle(current).opacity);
    }

    return opacity;
  });
}

/**
 * The player's button that moves it with the arrow keys (it has an accessible name)
 * @param page - A page of the app
 */
export const gripButton = (page: Page) => page.getByRole('button', { name: t('moveVideoPlayer'), exact: true });

/**
 * The player's picture-in-picture button (it has an accessible name)
 * @param page - A page of the app
 */
export const pipButton = (page: Page) => page.getByRole('button', { name: t('pictureInPicture'), exact: true });

/**
 * The mini player's picture-in-picture button, found by its icon: it is there or not whatever its name is
 * @param page - A page of the app
 */
export const pipIconButton = (page: Page) => iconButton(miniPlayer(page), 'picture-in-picture-bottom-right');

/**
 * Starts keeping the picture-in-picture events the page gets (`enter/leavepictureinpicture`), and what the video does
 * @param page - A page of the app
 */
export async function recordPictureInPicture(page: Page) {
  await page.evaluate(() => {
    const events: string[] = [];

    Object.defineProperty(globalThis, '__e2ePip', { value: events, configurable: true });

    for (const type of ['enterpictureinpicture', 'leavepictureinpicture']) {
      document.addEventListener(type, () => {
        events.push(type);
      }, { capture: true });
    }
  });
}

/**
 * The picture-in-picture events {@link recordPictureInPicture} has kept
 * @param page - A page of the app
 */
export async function pictureInPictureEvents(page: Page) {
  return await page.evaluate(() => [...(Reflect.get(globalThis, '__e2ePip') as string[])]);
}

/**
 * Whether the page's video is in picture-in-picture
 * @param page - A page of the app
 */
export async function isInPictureInPicture(page: Page) {
  return await page.evaluate(() => {
    const video = document.querySelector('video');

    return video !== null && document.pictureInPictureElement === video;
  });
}

/**
 * Waits until the video has advanced: its playback position moves forward from where it was when this was called
 * @param page - A page of the app
 * @param message - What the test says about it
 */
export async function expectVideoAdvances(page: Page, message: string) {
  const start = await page.evaluate(() => document.querySelector('video')?.currentTime ?? 0);

  await expect.poll(async () => await page.evaluate(() => document.querySelector('video')?.currentTime ?? 0), { message }).toBeGreaterThan(start + 0.2);
}

/**
 * Moves the keyboard focus to a control with the Tab key, as a user does: the page's last stop before the control has the
 * focus (a page's length of Tab presses would do the same, but an engine's sequential navigation starts from the page's top
 * only in some of them), and Tab goes on from there until the control has it
 * @param page - A page of the app
 * @param control - The control, which the keyboard has to reach
 */
export async function tabTo(page: Page, control: Locator) {
  // Attached first: a control that isn't there is never reached
  await expect(control).toBeAttached();
  await control.evaluate((element) => {
    const stops = [...document.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])')]
      .filter(stop => stop.checkVisibility());

    stops[stops.indexOf(element as HTMLElement) - 1]?.focus();
  });

  for (let presses = 0; presses < 3 && !(await control.evaluate(element => element === document.activeElement)); presses++) {
    await page.keyboard.press('Tab');
  }

  await expect(control, 'the keyboard reaches the control with Tab').toBeFocused();
}
