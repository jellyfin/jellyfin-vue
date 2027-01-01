import { expect, type Page, type WebSocketRoute } from '@playwright/test';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models/base-item-dto.js';
import { openItem, tasksButton } from './app.ts';

/**
 * Makes the app show a running task, as it does while the server refreshes a library: the server tells its clients over the
 * socket ("RefreshProgress"), and the test tells the page the same. No scan runs, so no other test's server is touched.
 * The page is loaded again, so that its socket is the one the test keeps, and shows the item's page.
 * @param page - A page of the app, signed in
 * @param item - The item the task is about, as the server lists it: a movie, which a real refresh of the libraries never
 * reports, so that no refresh finishes this task
 * @param progress - The task's progress, from 0 to 100 (below 100, so that it goes on running)
 * @returns The app bar's button of the running tasks, and a function that tells the page the task's new progress
 */
export async function showRunningTask(page: Page, item: BaseItemDto, progress = 50) {
  const sockets: WebSocketRoute[] = [];
  const tell = (value: number) => {
    for (const socket of sockets) {
      socket.send(JSON.stringify({ MessageType: 'RefreshProgress', Data: { ItemId: item.Id, Progress: String(value) } }));
    }
  };

  await page.routeWebSocket(/\/socket\?/, (socket) => {
    socket.connectToServer();
    sockets.push(socket);
  });
  await page.reload();

  // The app names a task after an item it has loaded: the page shows the item's page, which loads it
  await openItem(page, item);

  const button = tasksButton(page);

  // The page's socket opens after the page loaded, and its first messages may come before the app listens
  await expect(async () => {
    tell(progress);
    await expect(button).toBeVisible({ timeout: 1000 });
  }).toPass();

  return { button, tell };
}
