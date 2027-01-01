import { expect, type Page } from '@playwright/test';
import { exactly } from './app.ts';
import { languageButton, nativeName } from './language.ts';

/**
 * Chooses a language in the app bar's language menu by clicking its entry, as a user does (no invoker is assumed, so it
 * works on the pages of any menu system), and waits until the page's direction is the language's
 * @param page - A page of the app
 * @param code - The language's code, such as `ar`
 * @param direction - The direction of the language's text
 */
export async function chooseDirection(page: Page, code: string, direction: 'rtl' | 'ltr') {
  await languageButton(page).click();
  await page.getByRole('option').or(page.getByRole('listitem')).filter({ visible: true }).filter({ hasText: exactly(await nativeName(page, code)) }).first().click();
  await expect.poll(async () => await page.evaluate(() => getComputedStyle(document.body).direction), { message: 'the app shows the language\'s direction' }).toBe(direction);
}
