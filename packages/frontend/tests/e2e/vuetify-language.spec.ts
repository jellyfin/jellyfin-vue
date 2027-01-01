import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as vuetifyLocales from 'vuetify/locale';
import { getPackagePath } from '@jellyfin-vue/configs/utils';
import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { t } from '@jellyfin-vue/e2e/strings';
import { chooseLanguageEntry } from './helpers/language-entry.ts';
import { navigate } from './helpers/app.ts';

/*
 * The texts Vuetify's own components write follow the app's language, also in the languages whose code has two parts.
 */

test('in Português (Brasil), Vuetify\'s own texts are in Portuguese', async ({ app, user }) => {
  const folder = getPackagePath('@jellyfin-vue/i18n');

  if (!folder) {
    throw new Error('The @jellyfin-vue/i18n package was not found in the workspace');
  }

  const strings = JSON.parse(readFileSync(join(folder, 'strings', 'pt-BR.json'), 'utf8')) as Record<string, string | undefined>;
  const label = strings.maxAllowedRating ?? t('maxAllowedRating');
  // The bundle the app registers for pt-BR: Vuetify's own, for Brazilian Portuguese where it has one, else the Portuguese
  const bundles: Record<string, typeof vuetifyLocales.pt | undefined> = vuetifyLocales;
  const portuguese = (bundles.ptBR ?? vuetifyLocales.pt).input.clear.replace('{0}', () => label);
  const english = vuetifyLocales.en.input.clear.replace('{0}', () => label);

  expect(portuguese, 'Vuetify\'s Portuguese text differs from its English one').not.toBe(english);

  // A text Vuetify writes itself: the accessible name of the clear button of a field that has a value
  await navigate(app, `/settings/users/${user.id}`);
  await app.getByRole('tab', { name: t('parentalControl') }).click();
  await app.getByRole('combobox').first().click();
  await app.getByRole('option').nth(1).click();
  await app.keyboard.press('Escape');
  await chooseLanguageEntry(app, 'pt-BR');

  const clear = app.getByRole('button', { name: new RegExp(` ${RegExp.escape(label)}$`) });

  await expect(clear, 'the field\'s clear button').toHaveCount(1);
  await expect(clear, 'the clear button\'s name is in Portuguese').toHaveAccessibleName(portuguese);
});
