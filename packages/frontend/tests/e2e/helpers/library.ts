import { expect, type Locator, type Page } from '@playwright/test';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models/base-item-dto.js';
import { t } from '@jellyfin-vue/e2e/strings';
import { exactly, iconButton, menuButton, navigate } from './app.ts';
import { isTopmost } from './geometry.ts';

/**
 * The link of an item's title: the link named after the item that holds no picture, which a card has besides the link of
 * its picture
 * @param page - A page of the app
 * @param scope - The part of the page to look in
 * @param name - The item's name, as the server gives it
 */
export function titleLink(page: Page, scope: Locator, name: string) {
  return scope.getByRole('link', { name: exactly(name) }).filter({ hasNot: page.getByRole('img') });
}

/**
 * The card of an item on a library page: the innermost element that holds the card's two links to the item's page, its
 * picture's and its title's
 * @param page - A page of the app on a library page
 * @param name - The item's name, as the server gives it
 */
export async function itemCard(page: Page, name: string): Promise<Locator> {
  const main = page.getByRole('main');
  const title = titleLink(page, main, name);

  // Until the page that was shown before has left, it may still show the same item (the home page's carousels)
  await expect(title, `only the library page shows ${name}`).toHaveCount(1);

  const destination = await title.getAttribute('href');

  if (!destination) {
    throw new Error(`The title of the card of ${name} links nowhere`);
  }

  return main.locator('div').filter({ has: page.locator(`a[href=${JSON.stringify(destination)}]`).nth(1) }).last();
}

/**
 * Opens a library page and waits until it shows an item's card
 * @param page - A page of the app
 * @param libraryId - The id of the library, as the server gives it
 * @param name - The name of the item whose card is wanted
 */
export async function openLibraryCard(page: Page, libraryId: string, name: string) {
  await navigate(page, `/library/${libraryId}`);

  const card = await itemCard(page, name);

  await expect(card).toBeVisible();

  return card;
}

/**
 * Opens a card's menu with its button, shown while the pointer is over the card
 * @param card - An item's card
 */
export async function openCardMenu(card: Locator) {
  await card.hover();
  await menuButton(card).click();
}

/**
 * The toolbar of a library page: the bar that holds its Shuffle and Play buttons
 * @param page - A page of the app on a library page
 */
export function libraryToolbar(page: Page) {
  return page.locator('header').filter({ has: page.getByRole('button', { name: t('shuffle'), exact: true }) });
}

/**
 * A button of the library toolbar that opens a menu: in the order the toolbar has them (the type, the sort and the filter),
 * which is how to tell them apart on a phone, where they show only their icon
 * @param page - A page of the app on a library page of a library with views (such as movies or music)
 * @param which - The menu the button opens
 */
export function toolbarButton(page: Page, which: 'type' | 'sort' | 'filter') {
  const buttons = menuButton(libraryToolbar(page));

  if (which === 'type') {
    return buttons.first();
  }

  return which === 'filter' ? buttons.last() : buttons.nth(1);
}

/**
 * A button of an item's card, shown while the pointer is over the card. Known gap: the card's icon buttons have no
 * accessible name yet, so they are found by their icon (the menu's, by what it opens)
 * @param card - An item's card
 * @param which - Which button of the card: the play button over the picture, the like or played button, or the menu's
 */
export function cardButton(card: Locator, which: 'play' | 'like' | 'played' | 'menu') {
  switch (which) {
    case 'play': {
      return iconButton(card, 'play');
    }
    case 'like': {
      return iconButton(card, 'heart').or(iconButton(card, 'heart-outline'));
    }
    case 'played': {
      return iconButton(card, 'check');
    }
    case 'menu': {
      return menuButton(card);
    }
  }
}

/**
 * Checks that a card on a library page can be pressed: it is the topmost element at its centre, and a click on its title
 * opens its item's page
 * @param page - A page of the app on a library page
 * @param card - The item's card
 * @param item - The item, as the server lists it
 */
export async function expectCardOpens(page: Page, card: Locator, item: BaseItemDto) {
  const name = item.Name ?? '';

  expect(await isTopmost(card), 'the card is the topmost element at its centre').toBe(true);

  await titleLink(page, card, name).click();
  await expect(page).toHaveURL(url => url.hash === `#/item/${item.Id}`);
  await expect(page.getByRole('heading', { level: 1, name, exact: true })).toBeVisible();
}
