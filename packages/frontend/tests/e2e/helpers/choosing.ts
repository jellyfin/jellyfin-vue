import type { Locator, Page } from '@playwright/test';
import { exactly } from './app.ts';

/**
 * Chooses an entry of the menu a button opens. The menu is found by its entries and not by the invoker that ties it to its
 * button, so that the same steps describe what the user does with any menu of the app.
 * @param page - A page of the app
 * @param button - The menu's button
 * @param name - The entry's text
 */
export async function chooseEntry(page: Page, button: Locator, name: string) {
  await button.click();
  await page.getByRole('option', { name: exactly(name) }).or(page.getByRole('listitem').filter({ hasText: exactly(name) })).first().click();
}
