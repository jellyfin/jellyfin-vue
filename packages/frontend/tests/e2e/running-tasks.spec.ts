import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { boxOf, overlap } from './helpers/geometry.ts';
import { openMenu } from './helpers/menus.ts';
import { showRunningTask } from './helpers/tasks.ts';

/*
 * The menu of the running tasks fits a phone's screen.
 */

test.use({ viewport: { width: 390, height: 844 } });

test('the menu of the running tasks is inside the screen of a phone, next to its button', async ({ app, mediaItem }) => {
  const { button } = await showRunningTask(app, mediaItem('playable'));
  const menu = await openMenu(app, button);
  const [menuBox, buttonBox] = await Promise.all([boxOf(menu), boxOf(button)]);
  const { width, height } = app.viewportSize() ?? { width: 0, height: 0 };

  expect(menuBox.left, 'the menu is inside the screen, at the left').toBeGreaterThanOrEqual(0);
  expect(menuBox.top, 'the menu is inside the screen, at the top').toBeGreaterThanOrEqual(0);
  expect(menuBox.right, 'the menu is inside the screen, at the right').toBeLessThanOrEqual(width);
  expect(menuBox.bottom, 'the menu is inside the screen, at the bottom').toBeLessThanOrEqual(height);
  expect(overlap(menuBox, buttonBox), 'the menu does not cover its button').toBe(false);
  expect(Math.abs(menuBox.top - buttonBox.bottom), 'the menu is next to its button').toBeLessThanOrEqual(1);
});
