import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { signInOnAnotherDevice } from './helpers/mini-player-device.ts';
import { drag, freePoint, hoverPlayer, settledBox, showMiniPlayer } from './helpers/mini-player.ts';
import { drawn } from './helpers/app.ts';
import type { Box } from './helpers/geometry.ts';

/*
 * The mini video player's place and width are remembered on the device, and only there.
 */

const same = (actual: Box, expected: Box, message: string) => {
  for (const edge of ['left', 'top', 'right', 'bottom'] as const) {
    expect(actual[edge], `${message} (${edge})`).toBeCloseTo(expected[edge], 0);
  }
};

test('the player\'s place and width survive a reload, and another device has the default ones', async ({ app, baseURL, browser, libraryId, locale, mediaItem, server, user }) => {
  const playable = mediaItem('playable');
  const player = await showMiniPlayer(app, playable, libraryId('movies'));
  const initial = await settledBox(player);
  const from = freePoint(initial);

  await drag(app, from, { x: from.x - 200, y: from.y - 100 });

  const moved = await settledBox(player);

  expect(moved.left, 'the player was moved').toBeLessThan(initial.left - 100);

  // The width is the user's too, where the browser's handle resizes (the handle's own test judges that it does)
  await hoverPlayer(app, player, { x: 0.9, y: 0.9 });
  await drag(app, { x: moved.right - 3, y: moved.bottom - 3 }, { x: moved.right - 83, y: moved.bottom - 3 });

  const remembered = await settledBox(player);

  await app.reload();

  const again = await showMiniPlayer(app, playable, libraryId('movies'));

  same(await settledBox(again), remembered, 'after a reload the player is where and as wide as it was left');

  const requests: string[] = [];
  const other = await signInOnAnotherDevice(browser, { baseURL, locale, viewport: app.viewportSize() }, server.url, user, (path) => {
    requests.push(path);
  });

  try {
    const otherPlayer = await showMiniPlayer(other.page, playable, libraryId('movies'));

    same(await settledBox(otherPlayer), initial, 'on another device the player is at its default place and width');

    const otherFrom = freePoint(await settledBox(otherPlayer));

    await drag(other.page, otherFrom, { x: otherFrom.x - 200, y: otherFrom.y - 100 });
    await settledBox(otherPlayer);
    await drawn(other.page);

    expect(requests.length, 'the device\'s requests are being recorded').toBeGreaterThan(0);
    expect(requests.filter(path => path.includes('/DisplayPreferences/playbackSettings')), 'the player\'s place is not sent to the server').toEqual([]);
  } finally {
    await other.context.close();
  }
});
