import { expect, type Page } from '@playwright/test';
import type { User } from '../server/users.ts';
import { t } from '../strings.ts';

/**
 * Adds the server and signs in through the app's own pages, as a user does (server/add, then server/login, then
 * the home page). Pages opened later in the same browser context are signed in already.
 */
export async function signIn(page: Page, serverUrl: string, user: User) {
  await page.goto('/#/server/add');
  await page.getByLabel(t('serverAddress')).fill(serverUrl);
  await page.getByRole('button', { name: t('connect'), exact: true }).click();
  await page.waitForURL(url => url.hash.startsWith('#/server/login'));

  const manual = page.getByRole('button', { name: t('manualLogin'), exact: true });
  const username = page.getByLabel(t('username'), { exact: true });

  await expect(manual.or(username)).toBeVisible();

  if (await manual.isVisible()) {
    await manual.click();
  }

  await username.fill(user.name);
  await page.getByLabel(t('password'), { exact: true }).fill(user.password);
  await page.getByRole('button', { name: t('signIn'), exact: true }).click();
  await page.waitForURL(url => url.hash === '#/' || url.hash === '');
}
