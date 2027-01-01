import { expect, type Locator, type Page } from '@playwright/test';
import { menuEntries } from './menus.ts';
import { settledBox } from './mini-player.ts';

/**
 * A menu's entry, found by what it shows: whatever the menu is made of (its entries are found by their role), so that it
 * also serves the tests that run against an app whose menus are not popovers with invokers
 * @param page - The app's page, with the menu open
 * @param text - What the entry shows
 */
export function menuEntry(page: Page, text: string) {
  return menuEntries(page.locator('body')).filter({ hasText: text });
}

/**
 * Waits until an entry of an open menu is shown and has stopped moving (the menu ends its opening)
 * @param entry - The entry of the menu that is opening
 */
export async function shownEntry(entry: Locator) {
  await expect(entry).toBeVisible();

  return await settledBox(entry);
}

/**
 * Opens a menu with a click on its button, and chooses one of its entries with a click
 * @param page - The app's page
 * @param button - The button the menu opens from
 * @param text - What the entry shows
 */
export async function chooseEntry(page: Page, button: Locator, text: string) {
  await button.click();

  const entry = menuEntry(page, text);

  await shownEntry(entry);
  await entry.click();
}
