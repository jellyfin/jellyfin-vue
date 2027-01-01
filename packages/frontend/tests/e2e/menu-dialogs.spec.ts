import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { t } from '@jellyfin-vue/e2e/strings';
import { drawn, iconButton, openItem } from './helpers/app.ts';
import { boxOf } from './helpers/geometry.ts';
import { menuEntries, openMenu } from './helpers/menus.ts';
import { showRunningTask } from './helpers/tasks.ts';

/*
 * The menu of the running tasks stays open while the user works, but never covers a dialog.
 */

test('the running tasks\' menu is hidden under a dialog, and shows again at its button when the dialog closes', async ({ app, mediaItem }) => {
  const item = mediaItem('playable');
  const { button } = await showRunningTask(app, item);
  const tasks = await openMenu(app, button);

  // Where the menu is while it shows (it takes no box once a dialog hides it)
  const points = await tasks.evaluate((element) => {
    const { left, top, right, bottom } = element.getBoundingClientRect();
    const inset = 8;

    return [
      [(left + right) / 2, (top + bottom) / 2], [left + inset, top + inset], [right - inset, top + inset],
      [left + inset, bottom - inset], [right - inset, bottom - inset]
    ];
  });

  // The item page's own menu, whose Media Info entry opens a dialog. It is not a card, so Firefox's bug 1993692 doesn't move it
  await openItem(app, item);

  const itemMenu = await openMenu(app, iconButton(app.getByRole('main'), 'dots-vertical'));

  await menuEntries(itemMenu).filter({ hasText: t('mediaInfo') }).click();

  const dialog = app.getByRole('dialog');

  await expect(dialog).toBeVisible();
  await drawn(app);
  await expect(tasks, 'the menu of the tasks is still open').toHaveAttribute('popover', 'manual');

  await expect.poll(() => tasks.isVisible(), { message: 'the menu of the tasks is no longer shown over the dialog' }).toBe(false);

  const hits = await app.evaluate((at) => {
    const behind = [...document.querySelectorAll('[aria-modal="true"], .v-overlay__scrim')];

    return at.map(([x, y]) => behind.some(layer => layer.contains(document.elementFromPoint(x!, y!))));
  }, points);

  expect(hits, 'the points of the tasks\' menu, where the dialog or its scrim is').toEqual(points.map(() => true));

  await app.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(tasks, 'the menu of the tasks shows again').toBeVisible();

  await expect.poll(async () => {
    const [menuBox, buttonBox] = await Promise.all([boxOf(tasks), boxOf(button)]);

    return Math.abs(menuBox.top - buttonBox.bottom) <= 1;
  // The menu is placed again in the frames after the dialog has closed: the bound only ends a run where it never is
  }, { message: 'the menu of the tasks is next to its button', timeout: 10_000 }).toBe(true);
});
