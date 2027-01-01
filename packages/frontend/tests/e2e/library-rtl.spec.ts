import type { Page } from '@playwright/test';
import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { drawn } from './helpers/app.ts';
import { chooseLanguageEntry } from './helpers/language-entry.ts';
import { openLibraryCard } from './helpers/library.ts';

/*
 * In a right-to-left language the library's grid starts at the right edge.
 */

interface Placed {
  title: string;
  /** The distance from the grid's left edge to the card's, and from the card's right edge to the grid's */
  left: number;
  right: number;
  top: number;
}

/**
 * The cards the grid has placed at this scroll position, measured against its box. The grid places its cards itself (each
 * one carries its offsets), so that is where they are found.
 */
const placedCards = async (page: Page) => await page.evaluate(() => {
  const cards = [...document.querySelectorAll<HTMLElement>('[style*="--j-x"], [style*="translate"]')]
    .filter(element => element.checkVisibility() && element.querySelector('a[href*="#/item/"]'))
    // The innermost ones: the page's other translated boxes (the drawer) hold no link to an item
    .filter((element, _index, all) => all.every(other => other === element || !element.contains(other)));
  const grid = cards[0]?.parentElement?.getBoundingClientRect();
  const scroller = document.scrollingElement!;

  return {
    direction: cards[0]?.parentElement ? getComputedStyle(cards[0].parentElement).direction : undefined,
    overflow: scroller.scrollWidth - scroller.clientWidth,
    cards: grid
      ? cards.map((element): Placed => {
          const box = element.getBoundingClientRect();

          return { title: element.textContent.trim(), left: box.left - grid.left, right: grid.right - box.right, top: box.top - grid.top };
        })
      : []
  };
});

/**
 * Every card of the grid, whatever the scroll position: the page is scrolled through, and the cards seen are merged
 */
async function everyCard(page: Page) {
  const seen = new Map<string, Placed>();
  let overflow = 0;
  let direction: string | undefined;

  for (let y = 0; ; y += Math.round((page.viewportSize()?.height ?? 720) / 2)) {
    await page.evaluate(top => scrollTo(scrollX, top), y);
    await drawn(page);

    const placed = await placedCards(page);

    overflow = Math.max(overflow, placed.overflow);
    direction = placed.direction;

    for (const card of placed.cards) {
      // The card's place in the grid, whatever the scroll position: its top is relative to the grid's, which scrolls
      seen.set(card.title, card);
    }

    if (await page.evaluate(() => Math.ceil(scrollY + innerHeight) >= document.scrollingElement!.scrollHeight - 1)) {
      break;
    }
  }

  await page.evaluate(() => scrollTo(scrollX, 0));

  return { cards: seen.values().toArray(), overflow, direction };
}

/** The gap between the grid's start edge and its first row's cards, taking the nearest to the edge of every row */
const rows = (cards: Placed[], edge: 'left' | 'right') => {
  const tops = new Set(cards.map(card => Math.round(card.top))).values().toArray();

  return tops.map(top => Math.min(...cards.filter(card => Math.round(card.top) === top).map(card => card[edge])));
};

test('in a right-to-left language the library grid starts at the right edge, with every card inside it', async ({ app, libraryId, mediaItem }) => {
  await openLibraryCard(app, libraryId('movies'), mediaItem('library-movie-1').Name ?? '');

  const english = await everyCard(app);
  const startGap = rows(english.cards, 'left')[0] ?? 0;

  expect(english.cards.length, 'the grid in English has its cards').toBeGreaterThan(1);

  await chooseLanguageEntry(app, 'ar');

  const arabic = await everyCard(app);

  expect(arabic.direction, 'the grid is laid out right to left').toBe('rtl');

  const outside = arabic.cards.filter(card => card.left < -1 || card.right < -1);

  expect(arabic.cards.length, 'the grid in Arabic has its cards').toBeGreaterThan(1);
  expect.soft(outside.map(card => card.title), 'the cards outside the grid\'s box').toEqual([]);
  expect.soft(arabic.overflow, 'the page scrolls sideways by').toBeLessThanOrEqual(0);

  for (const gap of rows(arabic.cards, 'right')) {
    expect.soft(Math.abs(gap - startGap), 'the first card of a row from the right edge, as the English one is from the left').toBeLessThanOrEqual(1);
  }
});
