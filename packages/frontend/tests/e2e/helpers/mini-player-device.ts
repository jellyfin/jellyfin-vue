import { expect, type Browser, type BrowserContextOptions } from '@playwright/test';
import { t } from '@jellyfin-vue/e2e/strings';
import type { User } from '@jellyfin-vue/e2e/users';

/**
 * Signs a user in on another device: a browser context of its own (its own local storage, so its own device), through
 * the app's own pages as a user does
 * @param browser - The test's browser
 * @param options - The device: its address of the app, window, language and touch screen
 * @param serverUrl - The Jellyfin server's address
 * @param user - The user who signs in
 * @param record - Told the path of every request the new device's page makes, from before it signs in
 */
export async function signInOnAnotherDevice(browser: Browser, options: BrowserContextOptions, serverUrl: string, user: User, record?: (path: string) => void) {
  const context = await browser.newContext(options);
  const other = await context.newPage();

  other.on('request', request => record?.(new URL(request.url()).pathname));

  await other.goto('/#/server/add');
  await other.getByLabel(t('serverAddress')).fill(serverUrl);
  await other.getByRole('button', { name: t('connect'), exact: true }).click();
  await other.waitForURL(url => url.hash.startsWith('#/server/login'));

  const manual = other.getByRole('button', { name: t('manualLogin'), exact: true });
  const username = other.getByLabel(t('username'), { exact: true });

  await expect(manual.or(username)).toBeVisible();

  if (await manual.isVisible()) {
    await manual.click();
  }

  await username.fill(user.name);
  await other.getByLabel(t('password'), { exact: true }).fill(user.password);
  await other.getByRole('button', { name: t('signIn'), exact: true }).click();
  await other.waitForURL(url => url.hash === '#/' || url.hash === '');

  return { context, page: other };
}
