import type { Locator } from '@playwright/test';
import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { openLibraryCard, toolbarButton } from './helpers/library.ts';

/*
 * On a small screen the library toolbar's buttons show only their icon.
 */

test.use({ viewport: { width: 390, height: 844 } });

/**
 * Whether a button paints its icon: a picture of the button differs from one of it with its icon hidden
 * @param button - A button that holds an icon
 */
async function paintsIcon(button: Locator) {
  const icon = button.locator('[class*="mdi"]');
  const options = { animations: 'disabled', caret: 'hide' } as const;

  await expect(icon, 'the button holds an icon').toHaveCount(1);

  const shown = await button.screenshot(options);

  await icon.evaluate((element) => {
    element.style.visibility = 'hidden';
  });

  const hidden = await button.screenshot(options);

  return !shown.equals(hidden);
}

test('the library toolbar\'s filter button shows its icon on small screens', async ({ app, libraryId, mediaItem }) => {
  await openLibraryCard(app, libraryId('movies'), mediaItem('library-movie-1').Name ?? '');

  // The type button's icon is the control: the same check finds an icon that is painted
  expect(await paintsIcon(toolbarButton(app, 'type')), 'the type button paints its icon').toBe(true);
  expect(await paintsIcon(toolbarButton(app, 'filter')), 'the filter button paints its icon').toBe(true);
});
