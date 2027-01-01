import {
  useNavigatorLanguage,
  watchImmediate
} from '@vueuse/core';
import { computed } from 'vue';
import { isNil, sealed } from '@jellyfin-vue/shared/validation';
import type { KeysOfUnion } from 'type-fest';
import i18next from 'i18next';
import { languages } from '@jellyfin-vue/i18n';
import { vuetify } from '#/plugins/vuetify.ts';
import { SyncedStore } from '#/store/super/synced-store.ts';

/**
 * == INTERFACES AND TYPES ==
 * Casted typings for the CustomPrefs property of DisplayPreferencesDto
 */

export interface ClientSettingsState {
  locale?: string;
}

@sealed
class ClientSettingsStore extends SyncedStore<ClientSettingsState, KeysOfUnion<ClientSettingsState>> {
  private readonly _navigatorLanguage = useNavigatorLanguage();
  private readonly _BROWSER_LANGUAGE = computed(() =>
    /**
     * Removes the culture info from the language string, so 'es-ES' is recognised as 'es'
     */
    this._navigatorLanguage.language.value?.split('-', 1)[0]
  );

  /**
   * @param mode - If setting to undefined, auto locale is used
   */
  public readonly locale = computed({
    get: () => this._state.value.locale,
    set: (newVal?: string) => {
      const isAuto = isNil(newVal) || !languages.includes(newVal);

      this._state.value.locale = isAuto ? undefined : newVal;
    }
  });

  /**
   * == METHODS ==
   */
  private readonly _updateLocale = async (): Promise<void> => {
    const targetLocale = isNil(this.locale.value) ? this._BROWSER_LANGUAGE.value : this.locale.value;

    if (targetLocale) {
      await this.applyLanguage(targetLocale);
    }
  };

  /**
   * Shows the UI in a language. Vuetify's strings, <html lang> and <html dir> follow the language i18next resolved
   * (it may differ from the requested one, like a culture without strings), so they match what's on screen. The
   * direction goes on <html> because Vuetify only sets it on its own root, and content teleported to <body> must
   * inherit it. Every change of the UI's language goes through here (this store's locale, the setup wizard).
   */
  public readonly applyLanguage = async (language: string): Promise<void> => {
    await i18next.changeLanguage(language);

    const resolved = i18next.resolvedLanguage ?? language;

    /**
     * Vuetify's messages are keyed without hyphens (see localeTransform in @jellyfin-vue/i18n: 'pt-BR' is 'ptBR'),
     * so the resolved language needs the same transformation to find them
     */
    vuetify.locale.current.value = resolved.replaceAll('-', '');
    document.documentElement.lang = resolved;
    document.documentElement.dir = i18next.dir(resolved);
  };

  /**
   * Creates the store, ensuring the user's locale is fully loaded before resolving
   */
  public static async create(): Promise<ClientSettingsStore> {
    const store = new ClientSettingsStore();

    await store._updateLocale();

    /**
     * Registered after the initial load to avoid racing with it. It's immediate so that
     * changes that happened while loading (e.g. server sync, other tabs) are not lost
     */
    watchImmediate(
      [store._BROWSER_LANGUAGE, store.locale],
      store._updateLocale
    );

    return store;
  }

  private constructor() {
    super({
      defaultState: () => ({
        locale: undefined
      }),
      storeKey: 'clientSettings',
      resetOnLogout: true,
      persistenceType: 'localStorage'
    });

    /**
     * Full initialization logic (initial locale load and watchers) is inside the create() method
     */
  }
}

export const clientSettings = await ClientSettingsStore.create();
