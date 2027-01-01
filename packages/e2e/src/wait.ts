import { expect, type APIResponse } from '@playwright/test';
import { hangGuardMs } from '@jellyfin-vue/configs/playwright';

/**
 * Waits until a condition holds, checking it at Playwright's polling intervals. The bound only ends a wait that hangs
 * @param description - What is waited for, as a failure reports it
 * @param timeout - The bound, in milliseconds
 */
export async function until(condition: () => Promise<boolean>, description: string, timeout = hangGuardMs) {
  await expect.poll(condition, { message: `Waiting until ${description}`, timeout }).toBe(true);
}

/**
 * A successful answer; any other answer fails with its status and body
 */
export async function succeeded(response: APIResponse | Promise<APIResponse>) {
  const answer = await response;

  if (!answer.ok()) {
    throw new Error(`${answer.url()} answered ${answer.status()}: ${await answer.text()}`);
  }

  return answer;
}

/**
 * The JSON body of a successful answer; any other answer fails with its status and body
 */
export async function json<T>(response: APIResponse | Promise<APIResponse>): Promise<T> {
  return await (await succeeded(response)).json() as T;
}
