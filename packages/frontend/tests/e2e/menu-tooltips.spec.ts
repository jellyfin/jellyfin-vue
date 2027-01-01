import type { Page } from '@playwright/test';
import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { t } from '@jellyfin-vue/e2e/strings';
import { boxOf } from './helpers/geometry.ts';
import { openMenu, opened } from './helpers/menus.ts';
import { footerButton, playAlbum } from './helpers/music.ts';

/*
 * The tooltips of the buttons inside a menu go with the menu.
 */

/**
 * The tooltips that are open, each with its box and the box of the element it is anchored to (by the anchor's name)
 */
function openTooltips(page: Page) {
  return page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[role="tooltip"]:popover-open')].map((tooltip) => {
    const name = tooltip.style.getPropertyValue('position-anchor');
    const anchor = [...document.querySelectorAll('button')].find(button => getComputedStyle(button).anchorName === name);
    const box = (element: Element) => {
      const { left, top, right, bottom } = element.getBoundingClientRect();

      return { left, top, right, bottom };
    };

    return { text: tooltip.textContent.trim(), box: box(tooltip), anchor: anchor ? box(anchor) : undefined };
  }));
}

test('the tooltip of a button inside the queue closes with the queue, and the tooltips are at their buttons when it opens again', async ({ app, mediaItem }) => {
  await playAlbum(app, mediaItem('album-track-1'));

  const queueButton = footerButton(app, 'queue');
  const queue = await openMenu(app, queueButton);
  const clear = queue.getByRole('button').filter({ has: app.locator('[class~="i-mdi:playlist-remove"], [class~="i-mdi-playlist-remove"]') });
  const tooltip = app.getByRole('tooltip').filter({ hasText: t('clearQueue') });

  // The pointer rests on the button, so its tooltip opens
  await clear.hover();
  await expect(tooltip, 'the tooltip of the button shows').toBeVisible();

  const [tooltipBox, clearBox] = await Promise.all([boxOf(tooltip), boxOf(clear)]);
  const gap = clearBox.top - tooltipBox.bottom;

  expect(gap, 'the tooltip is above its button').toBeGreaterThan(0);

  /*
   * What the page has open when the queue fires its toggle event for closing: the tooltip must have gone by then, or it
   * stays on the screen over the page (the queue hides, not the tooltip)
   */
  const closing = await queue.evaluateHandle(menu => ({
    tooltips: new Promise<number>((resolve) => {
      menu.addEventListener('toggle', (event) => {
        if ((event as ToggleEvent).newState === 'closed') {
          resolve(document.querySelectorAll('[role="tooltip"]:popover-open').length);
        }
      });
    })
  }));

  await app.keyboard.press('Escape');
  await expect(queue).toBeHidden();
  expect(await closing.evaluate(state => state.tooltips), 'the tooltips open when the queue closed').toBe(0);

  // Opened again with the keyboard, its buttons' tooltips are where their buttons are, or not shown
  await queueButton.focus();
  await app.keyboard.press('Enter');
  await expect(queue).toBeVisible();
  await opened(queue);

  const shown = await openTooltips(app);

  for (const { text, box, anchor } of shown) {
    expect(anchor, `the tooltip "${text}" has its button`).toBeDefined();
    expect(Math.abs((box.bottom + gap) - anchor!.top), `the tooltip "${text}" is above its button, as before`).toBeLessThanOrEqual(1);
    expect(Math.abs(((box.left + box.right) / 2) - ((anchor!.left + anchor!.right) / 2)), `the tooltip "${text}" is centred on its button`).toBeLessThanOrEqual(1);
  }

  // The pointer leaves the button and comes back: its tooltip opens at it
  await app.mouse.move(clearBox.right + 200, clearBox.top - 200);
  await expect(tooltip).toBeHidden();
  await clear.hover();
  await expect(tooltip, 'the tooltip of the button shows again').toBeVisible();

  const [againBox, againClearBox] = await Promise.all([boxOf(tooltip), boxOf(clear)]);

  expect(Math.abs(againBox.bottom + gap - againClearBox.top), 'the tooltip is above its button, as before').toBeLessThanOrEqual(1);
});
