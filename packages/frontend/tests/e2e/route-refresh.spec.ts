import type { Page } from '@playwright/test';
import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { itemCard } from './helpers/library.ts';
import { navigate, openItem, playButton } from './helpers/app.ts';
import { fullPlayerButton } from './helpers/player.ts';

/*
 * The app refreshes the signed-in user and the server at every start, and gets the same data back: that must not make
 * the page the user is on load again. A new load of the page would cancel the navigation the user is making, or the
 * app's first one.
 */

/**
 * Makes the page refresh the stored user the way the app does when it gets the user from the server again: the same user,
 * with the time of its last activity updated, stored again. `when` says the moment of the refresh: 'on-navigation' or 'at-router-start'.
 */
const refreshUser = (when: string) => {
  const refresh = () => {
    const raw = localStorage.getItem('auth');

    if (!raw) {
      return;
    }

    const auth = JSON.parse(raw);

    auth.users[auth.currentUserIndex].LastActivityDate = new Date().toISOString();
    dispatchEvent(new StorageEvent('storage', { key: 'auth', oldValue: raw, newValue: JSON.stringify(auth), storageArea: localStorage }));

    const count = Number(sessionStorage.getItem('refreshes')) + 1;

    sessionStorage.setItem('refreshes', String(count));
  };

  if (when === 'on-navigation') {
    // The router's first navigation to the player: the refresh comes while its guards run, which Vuetify's overlays defer
    const hook = () => {
      const app = (document.body as unknown as { __vue_app__?: { config: { globalProperties: { $router?: Record<string, unknown> } } } } | null)?.__vue_app__;
      const router = app?.config.globalProperties.$router;

      if (!router) {
        setTimeout(hook, 0);

        return;
      }

      const push = (router.push as (to: unknown) => unknown).bind(router);

      router.push = (to: unknown) => {
        if (to === '/playback/video') {
          setTimeout(refresh, 0);
        }

        return push(to);
      };
    };

    hook();
  } else {
    // The router listens to the browser's history as it is created: the moment before its first navigation
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const original = EventTarget.prototype.addEventListener;

    EventTarget.prototype.addEventListener = new Proxy(original, {
      apply(target, thisArg: EventTarget, args: Parameters<EventTarget['addEventListener']>) {
        if (thisArg === globalThis && args[0] === 'popstate') {
          EventTarget.prototype.addEventListener = original;
          queueMicrotask(refresh);
        }

        Reflect.apply(target, thisArg, args);
      }
    });
  }
};

const refreshes = (page: Page) => page.evaluate(() => Number(sessionStorage.getItem('refreshes')));

test('the user refreshed while Play navigates right after a reload does not cancel the navigation', async ({ app, mediaItem }) => {
  const playable = mediaItem('playable');

  await openItem(app, playable);
  await app.addInitScript(refreshUser, 'on-navigation');
  await app.reload();
  await expect(playButton(app)).toBeEnabled();
  await playButton(app).click();

  await app.waitForURL(url => url.hash.startsWith('#/playback/video'));
  await expect(fullPlayerButton(app, 'minimize'), 'the full-page player is open').toBeVisible();
  expect(await refreshes(app), 'the user was refreshed during the navigation').toBe(1);
});

test('the user refreshed as the router starts keeps a reloaded library page', async ({ app, libraryId, mediaItem }) => {
  const playable = mediaItem('playable');
  const library = libraryId('movies');

  await navigate(app, `/library/${library}`);
  await itemCard(app, playable.Name ?? '');
  await app.addInitScript(refreshUser, 'at-router-start');
  await app.reload();

  await expect(await itemCard(app, playable.Name ?? '')).toBeVisible();
  await expect(app, 'the app stays on the library page').toHaveURL(new RegExp(`#/library/${library}`));
  expect(await refreshes(app), 'the user was refreshed as the router started').toBe(1);
});
