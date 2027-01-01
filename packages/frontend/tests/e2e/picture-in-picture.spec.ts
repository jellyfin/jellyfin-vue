import type { Page } from '@playwright/test';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models/base-item-dto.js';
import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { drawn, navigate } from './helpers/app.ts';
import { holdRequests } from './helpers/network.ts';
import { expectVideoAdvances, isInPictureInPicture, pictureInPictureEvents, pipButton, pipIconButton, recordPictureInPicture, showMiniPlayer, tabTo } from './helpers/mini-player.ts';
import { fullPlayerButton, miniPlayerButton } from './helpers/player.ts';

/*
 * The video goes to the browser's picture-in-picture window from the mini player and from the full-page player.
 */

test('where the browser has picture-in-picture, the mini player\'s button sends the video there and back, the focus kept', async ({ app, libraryId, mediaItem }) => {
  const player = await showMiniPlayer(app, mediaItem('playable'), libraryId('movies'));
  // Whether the browser has the API is what the button depends on: Playwright's WebKit has none
  const supported = await app.evaluate(() => 'pictureInPictureEnabled' in document && document.pictureInPictureEnabled);
  // Found by its icon first: the button's name is judged once it is there
  const button = pipIconButton(app);

  if (!supported) {
    await expect(button, 'the mini player has no picture-in-picture button where the browser has no picture-in-picture').toHaveCount(0);

    return;
  }

  await recordPictureInPicture(app);
  await expect(button, 'the mini player has a picture-in-picture button').toBeAttached();
  await expect(pipButton(app), 'the picture-in-picture button has an accessible name').toBeAttached();

  // The keyboard
  await tabTo(app, button);
  await app.keyboard.press('Enter');
  await expect.poll(async () => await pictureInPictureEvents(app), { message: 'the video enters picture-in-picture' }).toContain('enterpictureinpicture');
  // The mini player's own box is found by its visible buttons, so what is hidden is looked up by its video
  await expect(app.locator('video'), 'the mini player is hidden while its video is in picture-in-picture').toBeHidden();
  await expectVideoAdvances(app, 'the video goes on playing in picture-in-picture');

  await app.evaluate(async () => await document.exitPictureInPicture());
  await expect(player, 'the mini player is back once the video leaves picture-in-picture').toBeVisible();
  await expect(button, 'the focus is back on the button').toBeFocused();

  // Opening the full-page player takes the video out of picture-in-picture, into the page
  await app.keyboard.press('Enter');
  await expect.poll(async () => await isInPictureInPicture(app), { message: 'the video enters picture-in-picture again' }).toBe(true);
  await navigate(app, '/playback/video');
  await expect.poll(async () => await isInPictureInPicture(app), { message: 'the full-page player takes the video out of picture-in-picture' }).toBe(false);
  await expect(app.locator('video'), 'the video is in the full-page player').toBeVisible();
  await expectVideoAdvances(app, 'the video plays in the full-page player');
});

/**
 * Starts the video in the mini player, opens the full-page player with the mini player's button and sends the video to
 * picture-in-picture with the full-page player's own button
 */
async function pictureInPictureFromFullPage(page: Page, playable: BaseItemDto, libraryId: string) {
  const player = await showMiniPlayer(page, playable, libraryId);

  await recordPictureInPicture(page);
  await miniPlayerButton(page, 'expand').click();
  await page.waitForURL(url => url.hash.startsWith('#/playback/video'));
  await fullPlayerButton(page, 'pictureInPicture').click();
  await expect.poll(async () => await isInPictureInPicture(page), { message: 'the full-page player sends the video to picture-in-picture' }).toBe(true);

  return player;
}

test.describe('from the full-page player', () => {
  test('picture-in-picture survives minimizing', async ({ app, browserName, libraryId, mediaItem }) => {
    /*
     * Engine deviation: Playwright's WebKit (27.2, build 2413) has no Picture-in-Picture API (`document.pictureInPictureEnabled`
     * is missing), so the full-page player has nothing to start. Standard signal: the API's absence, asserted here as the
     * premise. Removal: when Playwright's WebKit has the API (this test then fails as an unexpected pass).
     */
    test.fail(browserName === 'webkit', 'Playwright\'s WebKit has no Picture-in-Picture API');
    expect(await app.evaluate(() => 'pictureInPictureEnabled' in document && document.pictureInPictureEnabled), 'the browser has picture-in-picture').toBe(true);

    await pictureInPictureFromFullPage(app, mediaItem('playable'), libraryId('movies'));
    await fullPlayerButton(app, 'minimize').click();
    await app.waitForURL(url => url.hash.startsWith('#/library'));
    await expect(app.getByRole('main').getByRole('link').filter({ hasNot: app.getByRole('img') }).first()).toBeVisible();

    /*
     * Engine deviation: Firefox 162 closes the picture-in-picture window when its video is moved to another place of the
     * document, which minimizing does (the video goes from the full-page player to the mini player); Chromium 161 and
     * Chrome 157 keep it. No spec requires either (Picture-in-Picture, section 3.2, lets the user agent leave
     * picture-in-picture); Mozilla bug 1667458 tracks the difference. Standard signal: `leavepictureinpicture`, on which
     * the app shows the mini player. Canary: "a video in picture-in-picture moved to another parent stays in
     * picture-in-picture" (@engine-canary). Removal: when a stable Firefox keeps the window through the move, the canary
     * and this test pass and Playwright reports them as failed ("expected to fail"): delete this annotation.
     */
    test.fail(browserName === 'firefox', 'Firefox closes the picture-in-picture window when the video moves to the mini player');
    expect(await isInPictureInPicture(app), 'minimizing leaves the video in picture-in-picture').toBe(true);
    await expectVideoAdvances(app, 'the video goes on playing in picture-in-picture after minimizing');
    // The mini player's own box is found by its visible buttons, so what is hidden is looked up by its video
    await expect(app.locator('video'), 'the mini player is hidden while the video is in picture-in-picture').toBeHidden();
  });

  test('the app keeps the picture-in-picture window through a page change the user abandons while the page loads', async ({ app, browserName, libraryId, mediaItem }) => {
    // Engine deviation: as in the previous test, Playwright's WebKit has no Picture-in-Picture API
    test.fail(browserName === 'webkit', 'Playwright\'s WebKit has no Picture-in-Picture API');
    expect(await app.evaluate(() => 'pictureInPictureEnabled' in document && document.pictureInPictureEnabled), 'the browser has picture-in-picture').toBe(true);

    await pictureInPictureFromFullPage(app, mediaItem('playable'), libraryId('movies'));

    // What the app asks of the browser, and whether it moves the video: Firefox closes the window itself when the video moves
    await app.evaluate(() => {
      const record = { exits: 0, moves: 0 };
      const exit: Document['exitPictureInPicture'] = Reflect.get(Document.prototype, 'exitPictureInPicture');

      Object.defineProperty(globalThis, '__e2ePipRecord', { value: record, configurable: true });
      Document.prototype.exitPictureInPicture = new Proxy(exit, {
        apply(target, document, args: []) {
          record.exits++;

          return Reflect.apply(target, document, args);
        }
      });
      new MutationObserver((changes) => {
        for (const change of changes) {
          for (const node of [...change.removedNodes, ...change.addedNodes]) {
            if (node instanceof Element && (node.matches('video') || node.querySelector('video'))) {
              record.moves++;
            }
          }
        }
      }).observe(document.body, { childList: true, subtree: true });
    });

    const slow = await holdRequests(app, /\/(Items|UserViews|Users\/[^/]+\/Items)(\?|\/|$)/);
    let finished = 0;

    const count = () => {
      finished++;
    };

    app.on('requestfinished', count);
    app.on('requestfailed', count);
    await fullPlayerButton(app, 'minimize').click();
    await app.waitForURL(url => url.hash.startsWith('#/library'));
    // The library's page is loading: its requests are held
    await slow.whenHeld();
    // The user goes forward to the full-page player again
    await app.evaluate(() => {
      history.forward();
    });
    await app.waitForURL(url => url.hash.startsWith('#/playback/video'));
    await expect(fullPlayerButton(app, 'minimize'), 'the full-page player is back').toBeVisible();

    const held = slow.count;
    const before = finished;

    slow.release();
    await expect.poll(() => finished - before, { message: 'the page the user left finishes loading' }).toBeGreaterThanOrEqual(held);
    await drawn(app);
    await drawn(app);

    const record = await app.evaluate(() => ({ ...(Reflect.get(globalThis, '__e2ePipRecord') as { exits: number; moves: number }) }));

    expect(record.exits, 'the page change the user abandoned does not make the app take the video out of picture-in-picture').toBe(0);
    expect(await app.evaluate(() => document.querySelector('video')?.paused), 'the video is not paused').toBe(false);
    await expectVideoAdvances(app, 'the video goes on playing');

    // Where the video did not move, nothing closed the window: where it moved, a browser may close it (see the canary)
    if (record.moves === 0) {
      expect(await isInPictureInPicture(app), 'the video is still in picture-in-picture').toBe(true);
    }
  });
});
