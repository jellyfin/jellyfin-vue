import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { drag, fixedArea, freePoint, gapsInside, settledBox, showMiniPlayer } from './helpers/mini-player.ts';

/*
 * The mini video player stays inside the viewport.
 */

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the mini player starts inside the viewport', async ({ app, libraryId, mediaItem }) => {
    const player = await showMiniPlayer(app, mediaItem('playable'), libraryId('movies'));
    const gaps = gapsInside(await settledBox(player), await fixedArea(app));

    // Layout rounding is at most 1 px
    expect(Math.min(...Object.values(gaps)), `the mini player is inside the viewport (its distances to the edges: ${JSON.stringify(gaps)})`).toBeGreaterThanOrEqual(-1);
  });
});

test('dragged to each corner, the mini player reaches the edges and never leaves the viewport', async ({ app, libraryId, mediaItem }) => {
  const player = await showMiniPlayer(app, mediaItem('playable'), libraryId('movies'));
  const area = await fixedArea(app);
  // The window's corners, the pointer moving past them too: the player stops at the edges
  const corners = [
    { name: 'top left', x: area.left, y: area.top, beyond: { x: area.left - 60, y: area.top - 60 } },
    { name: 'bottom right', x: area.right - 1, y: area.bottom - 1, beyond: { x: area.right + 60, y: area.bottom + 60 } },
    { name: 'top right', x: area.right - 1, y: area.top, beyond: { x: area.right + 60, y: area.top - 60 } },
    { name: 'bottom left', x: area.left, y: area.bottom - 1, beyond: { x: area.left - 60, y: area.bottom + 60 } }
  ];

  for (const corner of corners) {
    await drag(app, freePoint(await settledBox(player)), corner);

    const gaps = gapsInside(await settledBox(player), area);
    const toCornerX = corner.x === area.left ? gaps.left : gaps.right;
    const toCornerY = corner.y === area.top ? gaps.top : gaps.bottom;

    expect(Math.max(Math.abs(toCornerX), Math.abs(toCornerY)), `the player reaches the ${corner.name} corner of the viewport (distances ${JSON.stringify(gaps)})`).toBeLessThanOrEqual(1);

    await drag(app, freePoint(await settledBox(player)), corner.beyond);

    const beyondGaps = gapsInside(await settledBox(player), area);

    expect(Math.min(...Object.values(beyondGaps)), `dragged past the ${corner.name} corner, the player stays inside the viewport (${JSON.stringify(beyondGaps)})`).toBeGreaterThanOrEqual(-1);
  }
});

test('a player near the right edge stays inside, at the same distance from its corner, when the window shrinks', async ({ app, libraryId, mediaItem }) => {
  const player = await showMiniPlayer(app, mediaItem('playable'), libraryId('movies'));
  const start = await settledBox(player);
  const from = freePoint(start);

  // Up and to the left of its default place (the bottom right corner), but close to the right edge
  await drag(app, from, { x: from.x - 40, y: from.y - 120 });

  const before = await settledBox(player);
  const area = await fixedArea(app);
  const gapsBefore = gapsInside(before, area);

  expect(gapsBefore.right, 'the player is near the right edge').toBeGreaterThan(0);

  await app.setViewportSize({ width: 800, height: 520 });

  const after = await settledBox(player);
  const gapsAfter = gapsInside(after, await fixedArea(app));

  expect(Math.min(...Object.values(gapsAfter)), `the player is inside the smaller viewport (${JSON.stringify(gapsAfter)})`).toBeGreaterThanOrEqual(-1);
  expect(Math.abs(gapsAfter.right - gapsBefore.right), 'the player keeps its distance to the right edge').toBeLessThanOrEqual(1);
  expect(Math.abs(gapsAfter.bottom - gapsBefore.bottom), 'the player keeps its distance to the bottom edge').toBeLessThanOrEqual(1);
});
