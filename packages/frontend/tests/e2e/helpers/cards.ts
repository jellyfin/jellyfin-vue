import type { Locator } from '@playwright/test';

/**
 * Brings a card to the middle of the window and puts the pointer over it, which shows its buttons. The app bar and the
 * library's toolbar cover the top of the page, so a card that Playwright scrolled to the window's edge would be partly
 * under them.
 * @param card - An item's card
 */
export async function hoverCard(card: Locator) {
  await card.evaluate((element) => {
    element.scrollIntoView({ block: 'center', behavior: 'instant' });
  });
  await card.hover();
}

/**
 * The box that clips a card's buttons (its shape): the nearest ancestor of its play button that contains what it paints
 * @param card - An item's card
 */
export async function shapeBox(card: Locator) {
  return await card.evaluate((element) => {
    const play = element.querySelector('[class*="mdi"][class*="play"]')?.closest('button');
    let shape = play?.parentElement;

    while (shape && shape !== element && !/paint|strict|content/.test(getComputedStyle(shape).contain) && getComputedStyle(shape).overflow === 'visible') {
      shape = shape.parentElement;
    }

    if (!shape || shape === element) {
      throw new Error('The card has no element that clips its buttons');
    }

    const { left, top, right, bottom } = shape.getBoundingClientRect();

    return { left, top, right, bottom };
  });
}
