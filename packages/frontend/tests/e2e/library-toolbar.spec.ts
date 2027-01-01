import type { Locator, Page } from '@playwright/test';
import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { drawn, navigate } from './helpers/app.ts';
import { libraryToolbar, toolbarButton } from './helpers/library.ts';
import { holdRequests } from './helpers/network.ts';

/*
 * The library toolbar shows how many items the library has, which changes width as they load (a spinner, then the number).
 */

/** The Items requests of a library page that ask for all its items, which the page makes once it is shown */
const allItems = (url: URL) => url.pathname.endsWith('/Items') && url.searchParams.has('parentId') && !url.searchParams.has('limit');

/**
 * Where a button of the toolbar is, measured from the toolbar's start
 * @param toolbar - The library's toolbar
 * @param button - One of its buttons
 */
async function offset(toolbar: Locator, button: Locator) {
  const [bar, box] = await Promise.all([toolbar.boundingBox(), button.boundingBox()]);

  if (!bar || !box) {
    throw new Error('The toolbar or its button has no box');
  }

  return box.x - bar.x;
}

/**
 * Waits until the fonts the page uses are loaded: a font that finishes loading between two measurements changes the width
 * of the text set in it, and with it the place of what follows
 * @param page - A page of the app
 */
async function fontsLoaded(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

test('the library toolbar\'s buttons keep their place while the item count loads', async ({ app, libraryId }) => {
  const loading = await holdRequests(app, allItems);

  await navigate(app, `/library/${libraryId('movies')}`);
  await loading.whenHeld();

  const toolbar = libraryToolbar(app);
  const buttons = [toolbarButton(app, 'type'), toolbarButton(app, 'sort'), toolbarButton(app, 'filter')];
  const places = async () => await Promise.all(buttons.map(async button => await offset(toolbar, button)));
  /*
   * Where the buttons are once they have stopped moving: the same in two consecutive frames, as what the page's own
   * transitions still move is not what the test judges
   */
  const settledPlaces = async () => {
    let previous: string | undefined;

    await expect.poll(async () => {
      const state = JSON.stringify(await places());
      const settled = state === previous;

      await drawn(app);
      previous = state;

      return settled;
    }, { message: 'the buttons stop moving' }).toBe(true);

    return await places();
  };

  // Known gap: the spinner has no role, so it is found by what it is: a circular progress indicator (as the tasks' button's)
  await expect(toolbar.locator('svg[aria-valuemin]'), 'the count is loading').toBeVisible();

  await fontsLoaded(app);

  const before = await settledPlaces();

  loading.release();
  await expect(toolbar.getByText(/^\d+$/), 'the count is shown').toBeVisible();
  await fontsLoaded(app);
  expect(await settledPlaces(), 'the buttons\' places (type, sort, filter) once the count is shown, against while it loaded').toEqual(before);
});
