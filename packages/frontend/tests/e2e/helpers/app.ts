import { expect, type Locator, type Page } from '@playwright/test';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models/base-item-dto.js';
import { t } from '@jellyfin-vue/e2e/strings';

/**
 * Text as a regular expression that matches it whole
 * @param text - The text, taken literally
 */
export function exactly(text: string) {
  return new RegExp(String.raw`^\s*${RegExp.escape(text)}\s*$`);
}

/**
 * Goes to a page of the app: once the app is loaded, as its own links do (a change of the address's fragment, which keeps
 * what plays); else by loading the app at that page
 * @param page - A page of the browser
 * @param route - The app's route, such as `/item/<id>`
 */
export async function navigate(page: Page, route: string) {
  await (page.url().includes('#/')
    ? page.evaluate((hash) => {
        location.hash = hash;
      }, route)
    : page.goto(`/#${route}`));
}

/**
 * Waits until the page has drawn what the last change of its state made, which takes two frames: the first one runs the
 * updates the change asked for, and the second one is after they were drawn
 * @param page - A page of the app
 */
export async function drawn(page: Page) {
  await page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

/**
 * The item page's own Play (or Resume) button: the button that shows the word, never an icon button of the player or a
 * card, which has the name but shows no text
 * @param page - A page of the app on an item page
 */
export function playButton(page: Page) {
  const label = new RegExp(`^(${t('play')}|${t('resume')})$`);

  return page.getByRole('button', { name: label }).filter({ hasText: label });
}

/**
 * Opens an item's page and waits until it shows the item (its name as the page's heading) and its Play button
 * @param page - A page of the app
 * @param item - The item, as the server lists it
 */
export async function openItem(page: Page, item: BaseItemDto) {
  await navigate(page, `/item/${item.Id}`);
  await expect(page.getByRole('heading', { level: 1, name: item.Name ?? '', exact: true })).toBeVisible();
  await expect(playButton(page)).toBeEnabled();
}

/**
 * The button of a part of the page that opens a menu: the one that tells it opens a menu (`aria-haspopup`, as in
 * WAI-ARIA's menu button pattern). The app's icon buttons of the cards have no accessible name to find them by, and this
 * depends on no styling class.
 * @param scope - The part of the page that holds the button
 */
export function menuButton(scope: Locator) {
  return scope.locator('button[aria-haspopup="menu"]');
}

/**
 * The button of a part of the page that shows a glyph of the icon set (`i-mdi:<glyph>`, or `i-mdi-<glyph>`: both spellings
 * are in use). Known gap: the app's icon buttons (the cards', the players', the footer's, the app bar's) have no accessible
 * name yet, so they are found by what the user sees of them. Every such button is found through one helper of the tests
 * that uses this one, so that a name given to a button later is changed in one place.
 * @param scope - The part of the page that holds the button
 * @param glyph - The icon's name in the set, such as `heart-outline`
 */
export function iconButton(scope: Locator, glyph: string) {
  return scope.getByRole('button').filter({ has: scope.page().locator(`[class~="i-mdi:${glyph}"], [class~="i-mdi-${glyph}"]`) });
}

/**
 * The app bar: the header that holds the page's search field
 * @param page - A page of the app
 */
export function appBar(page: Page) {
  return page.locator('header').filter({ has: page.getByPlaceholder(t('search')) });
}

/**
 * The app bar's user button, which opens the user menu: its menu button that shows neither the language icon nor a running
 * task's spinner or check mark (nameless: the user's picture or initial)
 * @param page - A page of the app
 */
export function userButton(page: Page) {
  return menuButton(appBar(page)).filter({ hasNot: page.locator('[class~="i-mdi:language"], [class~="i-mdi:check"], svg[aria-valuemin]') });
}

/**
 * The app bar's button of the running tasks, shown only while a task runs or has just finished (nameless: a spinner, or a
 * check mark once they all finished)
 * @param page - A page of the app
 */
export function tasksButton(page: Page) {
  return menuButton(appBar(page)).filter({ has: page.locator('[class~="i-mdi:check"], svg[aria-valuemin]') });
}
