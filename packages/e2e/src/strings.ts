import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getPackagePath } from '@jellyfin-vue/configs/utils';
import { defaultConfig } from '@jellyfin-vue/configs/x18n';
import i18next from 'i18next';

const i18nPackage = getPackagePath('@jellyfin-vue/i18n');

if (!i18nPackage) {
  throw new Error('The @jellyfin-vue/i18n package was not found in the workspace');
}

/**
 * The language the app's strings are written in, the one the end-to-end configuration sets the browsers to
 */
const language = String(defaultConfig.sourceLocale);

const translator = i18next.createInstance();
const source = readFileSync(join(i18nPackage, 'strings', `${language}.json`), 'utf8');

await translator.init({
  lng: language,
  resources: { [language]: { translation: JSON.parse(source) as Record<string, string> } },
  // As the app sets it (packages/i18n/src/index.ts): values are put in as they are, never HTML-escaped
  interpolation: { escapeValue: false }
});

/**
 * The translator without the app's key typing, which the frontend's type declarations apply to every import of this file:
 * the keys given here are checked at run time, with `exists`
 */
const translate = translator.t.bind(translator) as unknown as (key: string, values: Record<string, string | number>) => string;

/**
 * A string of the app, as the user reads it, with its values put in
 */
export function t(key: string, values?: Record<string, string | number>): string {
  if (!translator.exists(key)) {
    throw new Error(`The app has no string "${key}"`);
  }

  return translate(key, { ...values });
}
