import { expect, test as base } from '@jellyfin-vue/e2e/fixtures';
import type { Page } from '@playwright/test';
import { boxOf, centreOf } from './helpers/geometry.ts';
import { signInOnAnotherDevice } from './helpers/mini-player-device.ts';
import { drawn } from './helpers/app.ts';
import { runClockUntil } from './helpers/clock.ts';
import { effectiveOpacity, settledBox, showMiniPlayer } from './helpers/mini-player.ts';
import { miniPlayerButton } from './helpers/player.ts';

/*
 * On a touch screen a tap reveals the mini video player's controls, and doesn't press the one under the finger.
 */

const test = base.extend<{ touch: Page }>({
  // A phone: a touch screen (and a mobile browser where the engine has one), with its own account session
  touch: async ({ baseURL, browser, browserName, locale, server, user }, use) => {
    const device = await signInOnAnotherDevice(browser, {
      baseURL, locale, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: browserName !== 'firefox'
    }, server.url, user);

    await use(device.page);
    await device.context.close();
  }
});

/**
 * Starts keeping what the page's buttons get clicked: the icon or name of the button each click reaches, or its target
 * @param page - A page of the app
 */
async function recordClicks(page: Page) {
  await page.evaluate(() => {
    const clicks: string[] = [];

    Object.defineProperty(globalThis, '__e2eClicks', { value: clicks, configurable: true });
    document.addEventListener('click', (event) => {
      const button = (event.target as Element).closest('button');

      clicks.push(button ? (button.getAttribute('aria-label') ?? /i-mdi[:-]([\w-]+)/.exec(button.querySelector('[class*="i-mdi"]')?.className ?? '')?.[1] ?? 'button') : 'elsewhere');
    }, { capture: true });
  });

  return {
    clicks: async () => await page.evaluate(() => [...(Reflect.get(globalThis, '__e2eClicks') as string[])]),
    /** Taps and waits until the tap's click has been dispatched */
    async tap(point: { x: number; y: number }) {
      const before = (await page.evaluate(() => (Reflect.get(globalThis, '__e2eClicks') as string[]).length));

      await page.touchscreen.tap(point.x, point.y);
      await expect.poll(async () => (await page.evaluate(() => (Reflect.get(globalThis, '__e2eClicks') as string[]).length)) - before, { message: 'the tap\'s click is dispatched' }).toBeGreaterThan(0);

      return (await page.evaluate(() => [...(Reflect.get(globalThis, '__e2eClicks') as string[])])).slice(before);
    }
  };
}

test('a tap reveals the controls without pressing the one under the finger, and the controls hide again', async ({ touch: app, libraryId, mediaItem }) => {
  const player = await showMiniPlayer(app, mediaItem('playable'), libraryId('movies'));
  const playPause = miniPlayerButton(app, 'playPause');
  const expand = miniPlayerButton(app, 'expand');
  const recorder = await recordClicks(app);
  const video = app.locator('video');
  const shown = async () => (await effectiveOpacity(playPause)) === 1;
  const hidden = async () => (await effectiveOpacity(playPause)) === 0;

  await settledBox(player);
  await expect.poll(hidden, { message: 'the controls are hidden before any tap' }).toBe(true);

  // The time is the test's from here on: the revealed controls hide after the app's own timeout, which no tap may race
  await app.clock.install();
  await app.clock.pauseAt(await app.evaluate(() => Date.now() + 1000));

  // A tap on the play button while it's hidden
  const wasPaused = await video.evaluate((element: HTMLVideoElement) => element.paused);
  const first = await recorder.tap(centreOf(await boxOf(playPause)));

  expect(first, 'the first tap reaches no control').not.toContain('play');
  expect(first, 'the first tap reaches no control').not.toContain('pause');
  expect(await video.evaluate((element: HTMLVideoElement) => element.paused), 'the first tap leaves the playback as it was').toBe(wasPaused);
  expect(await app.evaluate(() => Boolean(document.pictureInPictureElement)), 'the first tap starts no picture-in-picture').toBe(false);
  await expect.poll(shown, { message: 'the first tap reveals the controls' }).toBe(true);

  // A tap on the revealed play button reaches it
  const second = await recorder.tap(centreOf(await boxOf(playPause)));

  expect(second.some(control => control === 'play' || control === 'pause'), 'a tap on the revealed play button reaches it').toBe(true);
  await runClockUntil(app, hidden, 'the controls hide again after a while');

  // A tap on the hidden expand button: the full-page player stays closed, the controls show
  const third = await recorder.tap(centreOf(await boxOf(expand)));

  expect(third, 'a tap on the hidden expand button does not press it').not.toContain('arrow-expand-all');
  expect(new URL(app.url()).hash, 'a tap on the hidden expand button opens nothing').not.toContain('#/playback/video');
  await expect.poll(shown, { message: 'the tap reveals the controls' }).toBe(true);

  // A tap on the revealed one opens the full-page player, which the page's own timers and frames bring in
  await recorder.tap(centreOf(await boxOf(expand)));
  await app.clock.resume();
  await app.waitForURL(url => url.hash.startsWith('#/playback/video'));
});

test('a swipe that starts on a hidden control drags the player', async ({ touch: app, browserName, libraryId, mediaItem }) => {
  // Playwright sends touch moves only to Chromium (its touchscreen can only tap; the other engines' swipes can't be made)
  test.skip(browserName !== 'chromium', 'Playwright can only tap with Firefox\'s and WebKit\'s touch screens');

  const player = await showMiniPlayer(app, mediaItem('playable'), libraryId('movies'));
  const playPause = miniPlayerButton(app, 'playPause');

  await expect.poll(async () => await effectiveOpacity(playPause), { message: 'the controls are hidden' }).toBe(0);

  const start = await settledBox(player);
  const { x, y } = centreOf(await boxOf(playPause));
  const cdp = await app.context().newCDPSession(app);

  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await drawn(app);

  for (let step = 1; step <= 12; step++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - ((120 * step) / 12) }] });
    await drawn(app);
  }

  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();

  const end = await settledBox(player);

  expect(end.top - start.top, 'the swipe moves the player up with the finger').toBeLessThanOrEqual(-100);
});
