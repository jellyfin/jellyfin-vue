import type { Locator } from '@playwright/test';
import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { t } from '@jellyfin-vue/e2e/strings';
import { openLibraryCard, toolbarButton } from './helpers/library.ts';
import { clearMenuRecords, menuOf, menuRecords, opened, recordMenuAnimations } from './helpers/menus.ts';

/*
 * A menu opens growing out of its button, wherever the opening comes from: a click, the keyboard, or a script that
 * clicks the button without hovering or focusing it first.
 */

const openings = {
  'a click': async (button: Locator) => {
    await button.click();
  },
  'Enter on the focused button': async (button: Locator) => {
    await button.focus();
    await button.page().keyboard.press('Enter');
  },
  'a script\'s click, without hover or focus': async (button: Locator) => {
    await button.evaluate((element: HTMLElement) => {
      element.click();
    });
  }
};

for (const [way, open] of Object.entries(openings)) {
  test(`the library's sort menu grows out of its button when it opens with ${way}`, async ({ app, libraryId, mediaItem }) => {
    await recordMenuAnimations(app);
    await openLibraryCard(app, libraryId('movies'), mediaItem('library-movie-18').Name ?? '');

    const button = toolbarButton(app, 'sort');
    const menu = await menuOf(app, button);

    await app.mouse.move(1, 1);
    await expect(button, 'the sort button, named after the current sort').toHaveAccessibleName(t('sortByType', { type: t('name') }));
    await clearMenuRecords(app);
    await open(button);
    await expect(menu).toBeVisible();

    const id = await menu.evaluate(element => element.id);

    await expect.poll(async () => (await menuRecords(app)).animations.some(record => record.id === id), { message: 'the menu starts its opening animation' }).toBe(true);
    await opened(menu);

    const animation = (await menuRecords(app)).animations.findLast(record => record.id === id);

    if (!animation?.activator) {
      throw new Error('The menu started no opening animation, or its button has no box');
    }

    // The menu's first keyframe, applied to its layout box about its transform origin, is the box it starts from
    const [first] = animation.keyframes;
    const lengths = (value: unknown) => String(value).split(' ').map(length => Number(length.replace('px', '')));
    const [translateX = 0, translateY = 0] = lengths(first?.translate);
    const [scaleX = 1, scaleY = scaleX] = lengths(first?.scale);
    const [originX = 0, originY = 0] = lengths(animation.transformOrigin);
    const { layout, activator } = animation;
    const start = {
      left: layout.x + (originX * (1 - scaleX)) + translateX,
      top: layout.y + (originY * (1 - scaleY)) + translateY,
      width: layout.width * scaleX,
      height: layout.height * scaleY
    };

    // The corner of the menu that grows from the button is the one its origin is, which goes to the button's corner nearest to it
    const corner = { x: layout.x + originX, y: layout.y + originY };
    const corners = [activator.x, activator.x + activator.width].flatMap(x => [activator.y, activator.y + activator.height].map(y => ({ x, y })));
    const meeting = corners.toSorted((a, b) => Math.hypot(a.x - corner.x, a.y - corner.y) - Math.hypot(b.x - corner.x, b.y - corner.y))[0]!;
    const startCorner = { x: start.left + (originX * scaleX), y: start.top + (originY * scaleY) };

    expect({
      cornerOnButtonCorner: Math.hypot(startCorner.x - meeting.x, startCorner.y - meeting.y) <= 1,
      widthInButton: start.width <= activator.width + 1,
      heightInButton: start.height <= activator.height + 1
    }, 'the menu starts at its button: its corner on the button\'s corner nearest to it, no bigger than the button').toEqual({
      cornerOnButtonCorner: true,
      widthInButton: true,
      heightInButton: true
    });
  });
}
