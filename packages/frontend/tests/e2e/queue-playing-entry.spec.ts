import type { Locator } from '@playwright/test';
import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { menuButton } from './helpers/app.ts';
import { opened } from './helpers/menus.ts';
import { footer, footerButton, playAlbum } from './helpers/music.ts';

/*
 * In the queue, the entry that is playing shows no buttons: they are hidden, and the keyboard skips them.
 */

/** The name a track has in the queue's entries (the test album's tracks are named alike) */
const trackName = /Layout Song \d+/;

/**
 * Where the focus is among the queue's entries: the track's name of the entry that holds it, and whether it is on the
 * entry's item menu button
 * @param entries - The queue's entries of tracks
 */
async function focusedAt(entries: Locator) {
  return await entries.evaluateAll((elements, pattern) => {
    const active = document.activeElement;
    const entry = elements.find(element => element.contains(active));

    return {
      track: entry ? new RegExp(pattern).exec(entry.textContent)?.[0] : undefined,
      menu: active instanceof HTMLElement && active.matches('button[aria-haspopup="menu"]')
    };
  }, trackName.source);
}

test('the playing entry of the queue hides its item menu button, and the keyboard skips it', async ({ app, mediaItem }) => {
  await playAlbum(app, mediaItem('album-track-1'));

  await footerButton(app, 'queue').click();

  // Found by what they show, not through the queue's invoker, so that the test judges the entries and nothing else about the menu
  const entries = app.getByRole('listitem').filter({ hasText: trackName });

  await expect(entries.first()).toBeVisible();
  await opened(entries.first());

  const playing = await footer(app).getByText(trackName).textContent() ?? '';
  const names = await entries.evaluateAll((elements, pattern) => elements.map(element => new RegExp(pattern).exec(element.textContent)?.[0]), trackName.source);

  expect(names.length, 'the queue has several tracks').toBeGreaterThan(1);
  expect(names, 'the playing track is in the queue').toContain(playing);

  // What the user sees
  for (const [index, name] of names.entries()) {
    const button = menuButton(entries.nth(index));

    if (name === playing) {
      await expect.soft(button, 'the playing entry\'s item menu button is hidden').toBeHidden();
    } else {
      await expect.soft(button, `the item menu button of ${name} is shown`).toBeVisible();
    }
  }

  // What the keyboard reaches: Tab through the entries, from the first, until the focus leaves them
  await entries.first().focus();
  expect((await focusedAt(entries)).track, 'the keyboard starts at the first entry').toBe(names[0]);

  const reached: (string | undefined)[] = [];

  for (let at = await focusedAt(entries); at.track; at = await focusedAt(entries)) {
    if (at.menu) {
      reached.push(at.track);
    }

    await app.keyboard.press('Tab');
  }

  expect(reached, 'the entries whose item menu button the keyboard reached, in order').toEqual(names.filter(name => name !== playing));
});
