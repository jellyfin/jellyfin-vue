import type { Page } from '@playwright/test';
import { expect } from '@jellyfin-vue/e2e/fixtures';

/**
 * Lets the page's fake clock (installed by the test) run one second at a time until something the app does on a timer has
 * happened, judged by its state: the test names no time of the app's, as the app's timeouts are its own to change
 * @param page - A page of the app whose clock the test installed
 * @param happened - Whether the timer's effect can be seen
 * @param message - What the test waits for
 */
export async function runClockUntil(page: Page, happened: () => Promise<boolean>, message: string) {
  await expect.poll(async () => {
    await page.clock.runFor(1000);

    return await happened();
  }, { message }).toBe(true);
}
