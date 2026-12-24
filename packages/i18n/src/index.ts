import i18next, { type BackendModule } from 'i18next';
import { NOOP } from '@vue/shared';
import { resources } from 'virtual:i18next/resources';

/**
 * In @jellyfin-vue/frontend, see #/store/clientSettings to check where the current user language is initialised
 */

const DEFAULT_LANGUAGE = 'en';

await i18next
  /**
   * Lazy load the used locales only to save memory
   */
  .use({
    type: 'backend',
    callbackApi: false,
    init: NOOP,
    // eslint-disable-next-line @typescript-eslint/no-misused-promises -- i18next's types declare read() as void, but callbackApi: false accepts a promise
    read: async (language: string) => {
      const loadFn = resources[language];

      if (!loadFn) {
        throw new Error(`Language ${language} not found`);
      }

      return loadFn();
    }
  } satisfies BackendModule)
  .init({
    lng: DEFAULT_LANGUAGE,
    fallbackLng: DEFAULT_LANGUAGE,
    debug: import.meta.env.DEV,
    nonExplicitSupportedLngs: true,
    interpolation: {
      escapeValue: false
    }
  });

export const languages = Object.freeze(Object.keys(resources));
