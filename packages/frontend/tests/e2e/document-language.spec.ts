import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { t } from '@jellyfin-vue/e2e/strings';
import { chooseLanguageEntry } from './helpers/language-entry.ts';

/*
 * The page's language and direction follow the language of the UI.
 */

test('<html lang> and dir follow the UI language', async ({ app }) => {
  const html = app.locator('html');

  // The home page shows its sections: its loading moves the page and would close a menu opened meanwhile
  await expect(app.getByRole('heading', { name: t('libraries') })).toBeVisible();
  await chooseLanguageEntry(app, 'ar');
  await expect(html, 'the page is in Arabic').toHaveAttribute('lang', 'ar');
  await expect(html, 'Arabic is written right to left').toHaveAttribute('dir', 'rtl');

  await chooseLanguageEntry(app);
  await expect(html, 'the automatic language is the browser\'s, English').toHaveAttribute('lang', 'en');
  await expect(html, 'English is written left to right').toHaveAttribute('dir', 'ltr');
});

test.describe('in a browser whose language the app has no strings for', () => {
  test.use({ locale: 'fa-IR' });

  test('<html lang> and dir are those of the language the app shows', async ({ app }) => {
    const html = app.locator('html');

    // The UI is in the language the app resolved for the browser's (it has no Persian), not the one the browser asked for
    await expect(html, 'the page is in the language shown, English').toHaveAttribute('lang', 'en');
    await expect(html, 'that language is written left to right').toHaveAttribute('dir', 'ltr');
  });
});
