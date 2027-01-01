import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { drawn } from './helpers/app.ts';
import { boxOf, type Box } from './helpers/geometry.ts';
import { chooseDirection } from './helpers/mini-player-language.ts';
import { drag, fixedArea, gapsInside, hoverPlayer, settledBox, showMiniPlayer } from './helpers/mini-player.ts';
import { miniPlayerButton } from './helpers/player.ts';

/*
 * The mini video player is resized with the browser's own handle, which it shows while the pointer is over it.
 */

test('the player offers its resize handle only while the pointer is over it', async ({ app, libraryId, mediaItem }) => {
  const player = await showMiniPlayer(app, mediaItem('playable'), libraryId('movies'));
  const resizeOf = async () => await player.evaluate(element => getComputedStyle(element).resize);

  await settledBox(player);
  await app.mouse.move(1, 1);
  await drawn(app);
  expect(await resizeOf(), 'no handle with the pointer away').toBe('none');

  await hoverPlayer(app, player);
  expect(await resizeOf(), 'the handle is shown over the player, for its width only').toBe('horizontal');
});

test('the handle changes the width, the right edge follows the pointer and the height follows the video', async ({ app, browserName, libraryId, mediaItem }) => {
  const player = await showMiniPlayer(app, mediaItem('playable'), libraryId('movies'));
  const start = await settledBox(player);

  await hoverPlayer(app, player, { x: 0.9, y: 0.9 });

  // The browser draws its handle at the end of the bottom edge
  const handle = { x: start.right - 3, y: start.bottom - 3 };

  await drag(app, handle, { x: handle.x - 80, y: handle.y });

  const shrunk = await settledBox(player);

  /*
   * Engine deviation: Playwright's WebKit (27.2, build 2413) doesn't resize an element with CSS `resize` by dragging its
   * handle with the pointer (CSS UI 4: the user agent offers a mechanism to resize). Observed: the width stays after the drag.
   * Standard signal: none (a width changed, or not). Canary: none; the test reports it as wrong once WebKit resizes.
   * Removal: when Playwright's WebKit resizes by the handle (this test then fails as an unexpected pass).
   */
  test.fail(browserName === 'webkit', 'Playwright\'s WebKit does not resize the player by dragging the browser\'s handle');
  expect(shrunk.right - shrunk.left, 'dragging the handle 80 px to the left makes the player 80 px narrower').toBeCloseTo(start.right - start.left - 80, 0);
  expect(shrunk.right - start.right, 'the right edge, where the handle is, follows the pointer').toBeCloseTo(-80, 0);
  expect(shrunk.left, 'the left edge stays').toBeCloseTo(start.left, 0);

  const video = await boxOf(player.locator('video'));
  const natural = await player.locator('video').evaluate((element: HTMLVideoElement) => ({ width: element.videoWidth, height: element.videoHeight }));

  expect(video.right - video.left, 'the video fills the width').toBeCloseTo(shrunk.right - shrunk.left, 0);
  expect(shrunk.bottom - shrunk.top, 'the height follows the video\'s').toBeCloseTo((shrunk.right - shrunk.left) * natural.height / natural.width, 0);

  // Dragged far to the right: the player never leaves the viewport
  const grown = { x: shrunk.right - 3, y: shrunk.bottom - 3 };

  await hoverPlayer(app, player, { x: 0.9, y: 0.9 });
  await drag(app, grown, { x: (await fixedArea(app)).right + 40, y: grown.y });

  const gaps = gapsInside(await settledBox(player), await fixedArea(app));

  expect(Math.min(...Object.values(gaps)), `dragged far to the right, the player stays inside the viewport (${JSON.stringify(gaps)})`).toBeGreaterThanOrEqual(-1);
});

test('in a right-to-left language the handle is at the left and the edge follows the pointer', async ({ app, browserName, libraryId, mediaItem }) => {
  const player = await showMiniPlayer(app, mediaItem('playable'), libraryId('movies'));

  await chooseDirection(app, 'ar', 'rtl');
  await settledBox(player);
  await hoverPlayer(app, player, { x: 0.1, y: 0.9 });

  const start = await settledBox(player);

  expect(await player.evaluate(element => getComputedStyle(element).direction), 'the player is laid out right to left').toBe('rtl');

  // The browser draws its handle at the end of the bottom edge: the left one
  const handle = { x: start.left + 6, y: start.bottom - 6 };

  await drag(app, handle, { x: handle.x + 40, y: handle.y });

  const shrunk = await settledBox(player);

  // Engine deviation: as in the previous test, Playwright's WebKit does not resize by the browser's handle.
  test.fail(browserName === 'webkit', 'Playwright\'s WebKit does not resize the player by dragging the browser\'s handle');
  expect(shrunk.left - start.left, 'the left edge, where the handle is, follows the pointer').toBeCloseTo(40, 0);
  expect(shrunk.right, 'the right edge stays').toBeCloseTo(start.right, 0);
  expect(shrunk.right - shrunk.left, 'the width never collapses').toBeCloseTo(start.right - start.left - 40, 0);

  await hoverPlayer(app, player, { x: 0.1, y: 0.9 });
  await drag(app, { x: shrunk.left + 6, y: shrunk.bottom - 6 }, { x: shrunk.left - 54, y: shrunk.bottom - 6 });

  const grown = await settledBox(player);

  expect(grown.left - shrunk.left, 'dragged 60 px to the left, the left edge follows').toBeCloseTo(-60, 0);
  expect(grown.right, 'the right edge stays').toBeCloseTo(shrunk.right, 0);

  await drawn(app);
  await drawn(app);
  expect(await boxOf(player), 'the player keeps the place the gesture left it at').toEqual(grown);
});

test.describe('its controls are centred on the video', () => {
  /*
   * The player gets a width the way the browser's handle gives it (an inline width on the resizable box: the only way in an
   * engine that has no handle to drag): its default, a large one, and the smallest (its minimum width applies)
   */
  const widths = ['default', 'large', 'small'] as const;

  for (const width of widths) {
    test(`at the ${width} width`, async ({ app, libraryId, mediaItem }) => {
      const player = await showMiniPlayer(app, mediaItem('playable'), libraryId('movies'));

      const area = await fixedArea(app);
      const widthOf = { default: '', large: `${Math.min(800, area.right - area.left - 64)}px`, small: '0px' };

      await settledBox(player);
      await player.evaluate((element, wanted) => {
        element.style.width = wanted;
      }, widthOf[width]);

      await settledBox(player);

      const playPause = await boxOf(miniPlayerButton(app, 'playPause'));
      const row = await boxOf(miniPlayerButton(app, 'playPause').locator('..'));
      const topRow = await boxOf(miniPlayerButton(app, 'expand').locator('..'));
      const video = await boxOf(player.locator('video'));
      const centre = (box: Box) => ({ x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 });
      const dx = centre(playPause).x - centre(video).x;
      const dy = centre(playPause).y - centre(video).y;

      expect(row.top >= topRow.bottom - 1, 'the playback controls never reach the top row of buttons').toBe(true);

      if (width === 'small') {
        // The narrowest player has no room for the row to be centred: it sits right under the top row
        expect(row.top - topRow.bottom, 'with no room, the playback controls sit right under the top row').toBeLessThanOrEqual(1);
      } else {
        expect(Math.max(Math.abs(dx), Math.abs(dy)), `the play button is at the centre of the video (off by ${dx}, ${dy})`).toBeLessThanOrEqual(1);
      }
    });
  }
});
