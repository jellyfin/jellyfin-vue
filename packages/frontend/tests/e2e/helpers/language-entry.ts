import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { getPackagePath } from '@jellyfin-vue/configs/utils';
import { t } from '@jellyfin-vue/e2e/strings';
import { exactly } from './app.ts';
import { languageButton, nativeName } from './language.ts';

/**
 * Chooses a language in the app bar's language menu, as {@link chooseEntry} chooses an entry, and waits until the app shows
 * it: its search field's placeholder is the language's word for it
 * @param page - A page of the app
 * @param language - The language's code, or nothing for the automatic language
 */
export async function chooseLanguageEntry(page: Page, language?: string) {
  const folder = getPackagePath('@jellyfin-vue/i18n');

  if (!folder) {
    throw new Error('The @jellyfin-vue/i18n package was not found in the workspace');
  }

  const strings = language === undefined ? undefined : JSON.parse(readFileSync(join(folder, 'strings', `${language}.json`), 'utf8')) as Record<string, string | undefined>;
  const search = strings?.search ?? t('search');

  // The automatic language is the first entry, whatever language its text is in
  await languageButton(page).click();

  const entries = page.getByRole('option').or(page.getByRole('listitem')).filter({ visible: true });

  await (language === undefined ? entries.first() : entries.filter({ hasText: exactly(await nativeName(page, language)) }).first()).click();
  await expect(page.getByPlaceholder(search)).toBeVisible();
}
