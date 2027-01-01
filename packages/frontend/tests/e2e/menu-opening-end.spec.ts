import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { drawn } from './helpers/app.ts';
import { languageButton } from './helpers/language.ts';
import { openLibraryCard, toolbarButton } from './helpers/library.ts';
import { clearMenuRecords, menuOf, menuRecords, openMenu, recordMenuAnimations } from './helpers/menus.ts';

/*
 * A menu doesn't shrink or fade again as its opening ends, and it transitions as it closes where the browser can.
 */

test('a menu does not restart its transitions as its opening ends, and fades as it closes where the browser can', async ({ app, libraryId, mediaItem }) => {
  await recordMenuAnimations(app);
  await openLibraryCard(app, libraryId('movies'), mediaItem('library-movie-18').Name ?? '');
  await app.mouse.move(1, 1);

  const fadesOut = await app.evaluate(() => CSS.supports('overlay', 'auto'));
  const buttons = {
    type: toolbarButton(app, 'type'),
    sort: toolbarButton(app, 'sort'),
    filter: toolbarButton(app, 'filter'),
    language: languageButton(app)
  };
  const restarted: Record<string, string[]> = {};
  const closing: Record<string, string[]> = {};

  for (const [name, button] of Object.entries(buttons)) {
    const menu = await menuOf(app, button);
    const id = await menu.evaluate(element => element.id);

    await clearMenuRecords(app);
    await openMenu(app, button);

    // The opening animation has finished, and the menu has drawn two frames since: WebKit would have started the transitions by then
    await expect.poll(async () => (await menuRecords(app)).animations.find(animation => animation.id === id)?.finishedAt !== undefined, { message: `the ${name} menu's opening animation finishes` }).toBe(true);
    await drawn(app);

    const { animations, transitions } = await menuRecords(app);
    const startedAt = animations.find(animation => animation.id === id)?.startedAt ?? Infinity;

    restarted[name] = transitions.filter(transition => transition.id === id && transition.startedAt >= startedAt && ['opacity', 'scale', 'translate'].includes(transition.property)).map(transition => transition.property);

    await clearMenuRecords(app);
    await app.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    closing[name] = (await menuRecords(app)).transitions.filter(transition => transition.id === id).map(transition => transition.property);
  }

  if (fadesOut) {
    expect(Object.values(closing).map(properties => properties.includes('opacity')), 'every menu fades as it closes').toEqual([true, true, true, true]);
  }

  expect(restarted, 'no menu starts an opacity, scale or translate transition once its opening has finished').toEqual({ type: [], sort: [], filter: [], language: [] });
});
