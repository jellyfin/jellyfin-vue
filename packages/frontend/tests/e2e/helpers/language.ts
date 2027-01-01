import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { getPackagePath } from '@jellyfin-vue/configs/utils';
import { t } from '@jellyfin-vue/e2e/strings';
import { exactly, menuButton } from './app.ts';
import { menuEntries, openMenu } from './menus.ts';

/**
 * The app's language button, the one that opens the language menu (nameless: its icon is a globe)
 * @param page - A page of the app, or of the server pages that have the language menu too
 */
export function languageButton(page: Page) {
  return menuButton(page.locator('body')).filter({ has: page.locator('[class~="i-mdi:language"]') }).first();
}

/**
 * A language's name in that language, as the language menu shows it: the browser's own name for it, in its first letter
 * capitalised
 * @param page - A page of the app, whose browser knows the names
 * @param code - The language's code, such as `ar` or `pt-BR`
 */
export async function nativeName(page: Page, code: string) {
  return await page.evaluate((language) => {
    const name = new Intl.DisplayNames([language], { type: 'language' }).of(language) ?? language;

    return name.charAt(0).toUpperCase() + name.slice(1);
  }, code);
}

/**
 * What the app's translation of "Language" is in a language: its own file's text, or English where the file has none
 */
function languageWord(code: string) {
  const folder = getPackagePath('@jellyfin-vue/i18n');

  if (!folder) {
    throw new Error('The @jellyfin-vue/i18n package was not found in the workspace');
  }

  const strings = JSON.parse(readFileSync(join(folder, 'strings', `${code}.json`), 'utf8')) as Record<string, string | undefined>;

  return strings.language ?? t('language');
}

/**
 * Chooses a language in the language menu and waits until the app shows it: its button's tooltip, which every language
 * writes its own word in, has changed to it
 * @param page - A page of the app
 * @param language - The language's code (its name is found as the menu shows it), or nothing for the automatic language
 */
export async function chooseLanguage(page: Page, language?: string) {
  const word = language === undefined ? t('language') : languageWord(language);
  const previous = await page.locator('[role="tooltip"]').filter({ hasText: word }).count();
  const menu = await openMenu(page, languageButton(page));
  const name = language === undefined ? '' : await nativeName(page, language);

  // The automatic language is the first entry, whatever language its text is in
  await (language === undefined ? menuEntries(menu).first() : menuEntries(menu).filter({ hasText: exactly(name) }).first()).click();
  await expect(menu).toBeHidden();

  // Waiting for the word only where the choice changes it; the tooltip exists in the page even while it isn't shown
  if (previous === 0) {
    await expect(page.locator('[role="tooltip"]').filter({ hasText: word }).first()).toBeAttached();
  }
}
