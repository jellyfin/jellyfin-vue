import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { effectiveOpacity, expectVideoAdvances, drag, freePoint, gapsInside, fixedArea, settledBox, showMiniPlayer } from './helpers/mini-player.ts';
import { drawn, navigate } from './helpers/app.ts';
import { runClockUntil } from './helpers/clock.ts';
import { holdRequests } from './helpers/network.ts';
import { holdRouteTransitions } from './helpers/route-transitions.ts';
import { fullPlayerButton, miniPlayer, miniPlayerButton } from './helpers/player.ts';

/*
 * The video goes on playing in whichever player is shown as the app changes between the mini player's page and the
 * full-page player, and the mini player can be moved once the app is back at its page.
 */

/**
 * Remembers the page's video element, to tell later that the video in the shown player is the same one
 * @param page - A page of the app
 */
async function rememberVideo(page: Page) {
  await page.evaluate(() => {
    Object.defineProperty(globalThis, '__e2eVideo', { value: document.querySelector('video'), configurable: true });
  });
}

/**
 * Whether the page's video is the one {@link rememberVideo} kept, and it is in the document and plays
 * @param page - A page of the app
 */
async function videoState(page: Page) {
  return await page.evaluate(() => {
    const video = document.querySelector('video');

    return { same: video === Reflect.get(globalThis, '__e2eVideo'), connected: video?.isConnected ?? false, paused: video?.paused ?? true };
  });
}

/**
 * Whether the user sees an element gone or going: with a transition of its own or of an ancestor that takes its opacity to
 * 0 (the test holds the transitions of the page change, those of the controls' hiding too), or invisible with none of them
 * running (an ancestor's transition that brings the page in also makes it invisible, for a while)
 * @param locator - The element
 */
async function hidesOrHidden(locator: Locator) {
  const transitions = await locator.evaluate((element) => {
    const opacities: (string | undefined)[] = [];

    for (let current: Element | null = element; current; current = current.parentElement) {
      for (const animation of current.getAnimations()) {
        if (animation instanceof CSSTransition && animation.transitionProperty === 'opacity' && animation.effect instanceof KeyframeEffect) {
          opacities.push(animation.effect.getKeyframes().at(-1)?.opacity?.toString());
        }
      }
    }

    return opacities;
  });

  return transitions.includes('0') || (transitions.length === 0 && await effectiveOpacity(locator) === 0);
}

test('the video keeps playing in the full-page player when it re-renders while the page it replaces is still leaving', async ({ app, libraryId, mediaItem }) => {
  await showMiniPlayer(app, mediaItem('playable'), libraryId('movies'));
  await rememberVideo(app);
  // The time is the test's: the full-page player's controls hide after the app's own timeout, which the test doesn't wait for
  await app.clock.install();

  const transitions = await holdRouteTransitions(app);

  await miniPlayerButton(app, 'expand').click();
  await transitions.started();

  const minimize = fullPlayerButton(app, 'minimize');

  // The full-page player has been made while the library is leaving: its timer runs out, and it renders again
  await runClockUntil(app, async () => (await minimize.count()) > 0 && await hidesOrHidden(minimize), 'the full-page player hides its controls while the library is leaving');
  await transitions.finish();
  await app.waitForURL(url => url.hash.startsWith('#/playback/video'));
  await expect(minimize, 'the full-page player is shown').toBeVisible();
  await expect.poll(async () => await effectiveOpacity(minimize), { message: 'the full-page player has hidden its controls: its timer ran out before it was shown' }).toBe(0);

  // The mini player is not shown with the full-page player: the video that is shown is the full-page player's
  await expect(miniPlayerButton(app, 'expand'), 'the mini player is not shown').toBeHidden();
  await expect(app.locator('video'), 'the video is shown in the full-page player').toBeVisible();

  const state = await videoState(app);

  expect(state, 'the video is the same one, in the document and playing').toEqual({ same: true, connected: true, paused: false });
  await expectVideoAdvances(app, 'the video goes on playing in the full-page player');
});

test('the video keeps playing in the mini player when it re-renders while the full-page player is still leaving', async ({ app, baseURL, libraryId, mediaItem }) => {
  await showMiniPlayer(app, mediaItem('playable'), libraryId('movies'));
  await miniPlayerButton(app, 'expand').click();
  await app.waitForURL(url => url.hash.startsWith('#/playback/video'));

  const minimize = fullPlayerButton(app, 'minimize');

  await expect(minimize).toBeVisible();
  await rememberVideo(app);

  const transitions = await holdRouteTransitions(app);

  await minimize.click();
  await transitions.started();

  /*
   * Another window of the app (the same browser, so the same storage) writes where the mini player is: the browser tells
   * this window by a `storage` event, and the mini player, which the library's page is bringing in, renders again
   */
  const other = await app.context().newPage();

  try {
    await other.route('**/e2e-storage', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>storage</title>' }));
    await other.goto(`${baseURL}/e2e-storage`);
    await other.evaluate(() => {
      const settings = JSON.parse(localStorage.getItem('playbackSettings') ?? '{}') as Record<string, unknown>;

      localStorage.setItem('playbackSettings', JSON.stringify({ ...settings, 'miniVideoPlayer.position': { x: 40, y: 40, right: true, bottom: true } }));
    });
  } finally {
    await other.close();
  }

  await transitions.finish();
  await app.waitForURL(url => url.hash.startsWith('#/library'));

  const player = miniPlayer(app);

  await expect(player, 'the mini player is shown').toBeVisible();

  // The premise: the mini player took the place the other window wrote
  const [box, area] = await Promise.all([settledBox(player), fixedArea(app)]);
  const gaps = gapsInside(box, area);

  expect([Math.round(gaps.right), Math.round(gaps.bottom)], 'the mini player is where the other window put it').toEqual([40, 40]);

  const state = await videoState(app);

  expect(state, 'the video is the same one, in the document and playing').toEqual({ same: true, connected: true, paused: false });
  await expectVideoAdvances(app, 'the video goes on playing in the mini player');
});

test('presses on the full-page player while the app returns to a slow page throw nothing, and the mini player can be moved after', async ({ app, libraryId, mediaItem }) => {
  await showMiniPlayer(app, mediaItem('playable'), libraryId('movies'));

  // The page the app returns to: a search, which always asks the server (a library's page may be drawn from what the app kept)
  await navigate(app, '/search?q=Layout');
  await expect(app.getByRole('main').getByRole('link').first(), 'the search shows its results').toBeVisible();
  await miniPlayerButton(app, 'expand').click();
  await app.waitForURL(url => url.hash.startsWith('#/playback/video'));

  const minimize = fullPlayerButton(app, 'minimize');
  const errors: string[] = [];

  await expect(minimize).toBeVisible();
  app.on('pageerror', (error) => {
    errors.push(error.message);
  });

  // The search is slow: its requests are held until the test lets them through
  const slow = await holdRequests(app, /\/(Items|UserViews|Users\/[^/]+\/Items)(\?|\/|$)/);

  await minimize.click();
  await app.waitForURL(url => url.hash.startsWith('#/search'));
  await slow.whenHeld();
  await expect(minimize, 'the full-page player is still the one shown').toBeVisible();

  // An empty point of the full-page player: nothing interactive is there
  const point = await app.evaluate(() => ({ x: innerWidth / 2, y: innerHeight / 2 }));

  expect(await app.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest('button, a, input, [role="slider"]')), point), 'the point pressed is no control').toBe(false);

  for (let presses = 0; presses < 3; presses++) {
    await app.mouse.move(point.x, point.y);
    await app.mouse.down();
    await app.mouse.up();
    await expect(minimize, 'the full-page player is still the one shown').toBeVisible();
  }

  slow.release();

  // The mini player's locator also matches the full-page player's elements, which hold the video too, while it is leaving
  await expect(minimize, 'the full-page player has left').toBeHidden();

  const player = miniPlayer(app);

  await expect(player, 'the app is back at the search, with the mini player').toBeVisible();
  await drawn(app);
  expect(errors, 'the presses on the full-page player threw nothing').toEqual([]);

  const initial = await settledBox(player);
  const from = freePoint(initial);

  await drag(app, from, { x: from.x - 200, y: from.y - 100 });
  expect((await settledBox(player)).left, 'the mini player is moved with the pointer').toBeLessThan(initial.left - 100);
});
