import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { t } from '@jellyfin-vue/e2e/strings';
import { drawn, iconButton, openItem } from './helpers/app.ts';
import { isTopmost, type Box } from './helpers/geometry.ts';
import { chooseEntry } from './helpers/menu-entries.ts';

/*
 * A dialog that covers the whole screen (Media Info on a phone) covers all of what the page shows, up to the page's
 * scrollbar, and all of it can be clicked.
 */

test.use({
  viewport: { width: 390, height: 844 },
  // Chromium's headless mode hides the scrollbars by default: a user's browser has classic ones, which take room
  launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] }
});

test('a full-screen dialog covers the screen up to the scrollbar, and none of it is clipped away', async ({ app, browserName, mediaItem }) => {
  await openItem(app, mediaItem('playable'));

  // What fixed layers should cover: the viewport without the scrollbar, measured before the dialog blocks the page's scroll
  const screen = await app.evaluate(() => ({ width: document.documentElement.clientWidth, height: document.documentElement.clientHeight }));

  if (browserName === 'chromium') {
    // The premise: the browser paints a classic scrollbar, which is what used to narrow the dialog
    expect(await app.evaluate(() => innerWidth), 'the browser paints a scrollbar that takes room').toBeGreaterThan(screen.width);
  }

  await chooseEntry(app, iconButton(app.getByRole('main'), 'dots-vertical'), t('mediaInfo'));

  const dialog = app.getByRole('dialog');

  await expect(dialog).toBeVisible();
  // The dialog and its scrim have ended their transitions
  await expect.poll(() => app.evaluate(() => document.getAnimations().some(animation => animation.effect instanceof KeyframeEffect
    && animation.effect.target?.closest('.v-overlay') !== null && Number.isFinite(animation.effect.getComputedTiming().endTime)
    && animation.playState === 'running')), { message: 'the dialog ends its opening' }).toBe(false);
  await drawn(app);

  const boxes = await dialog.evaluate((element) => {
    const box = (target: Element): Box => {
      const { left, top, right, bottom } = target.getBoundingClientRect();

      return { left, top, right, bottom };
    };
    // Vuetify's scrim, the layer that dims the page behind the dialog, is the only part of the dialog's overlay that is no content
    const scrim = element.closest('.v-overlay')?.querySelector('.v-overlay__scrim');

    return { dialog: box(element), scrim: scrim ? box(scrim) : undefined };
  });
  const whole = { left: 0, top: 0, right: screen.width, bottom: screen.height };
  // Layout rounding is the only difference allowed
  const covers = (box: Box | undefined) => box !== undefined && box.left <= whole.left + 1 && box.top <= whole.top + 1
    && box.right >= whole.right - 1 && box.bottom >= whole.bottom - 1;

  expect(boxes.scrim, 'the dialog has a scrim').toBeDefined();
  expect(covers(boxes.scrim), `the scrim covers the screen (0, 0 to ${screen.width}, ${screen.height}), it is at ${JSON.stringify(boxes.scrim)}`).toBe(true);

  // Nothing of the dialog is cut away: it is the topmost element at its centre and near each of its corners
  for (const where of ['topLeft', 'topRight', 'bottomLeft', 'bottomRight'] as const) {
    expect(await isTopmost(dialog, { inset: where, by: 6 }), `the dialog is the topmost element near its ${where} corner`).toBe(true);
  }

  expect(await isTopmost(dialog), 'the dialog is the topmost element at its centre').toBe(true);
  expect(covers(boxes.dialog), `the dialog covers the screen (0, 0 to ${screen.width}, ${screen.height}), it is at ${JSON.stringify(boxes.dialog)}`).toBe(true);
});
