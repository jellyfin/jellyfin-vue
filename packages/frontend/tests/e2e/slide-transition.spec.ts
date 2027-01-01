import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { menuOf } from './helpers/menus.ts';
import { footerButton, playAlbum } from './helpers/music.ts';

/*
 * The queue's menu keeps the slide-y transition of Vuetify's menus: it slides in from a little above, with the theme's
 * default easing.
 */

test('the queue menu slides in from four steps of the spacing above with the theme\'s default easing', async ({ app, mediaItem }) => {
  await playAlbum(app, mediaItem('album-track-1'));

  // The closed menu is in the state its transition starts from (and ends in, as it closes): what it is when the menu is shut is what it opens from
  const menu = await menuOf(app, footerButton(app, 'queue'));

  /*
   * Read from the closed menu's own style, not from the transition as it runs: WebKit (2413) doesn't always start a
   * popover's transition as it opens (no `transitionrun`, with nothing else different), so a test that waits for it would
   * depend on the machine's load.
   */
  const slide = await menu.evaluate((element) => {
    const style = getComputedStyle(element);

    return { opacity: style.opacity, translate: style.translate, properties: style.transitionProperty, easing: style.transitionTimingFunction };
  });

  // The default: the easing of an element with a transition that names none of its own, and four steps of the spacing, as the page measures them
  const reference = await app.evaluate(() => {
    const probe = document.createElement('div');
    const step = document.createElement('div');

    probe.className = 'uno-transition-opacity';
    step.style.width = 'calc(var(--spacing) * 4)';
    document.body.append(probe, step);

    const reference = { easing: getComputedStyle(probe).transitionTimingFunction, distance: step.getBoundingClientRect().width };

    probe.remove();
    step.remove();

    return reference;
  });

  expect(reference.distance, 'the theme has a spacing').toBeGreaterThan(0);
  expect(slide.properties.split(', '), 'the menu transitions its opacity and its translate').toEqual(expect.arrayContaining(['opacity', 'translate']));
  expect({ opacity: slide.opacity, translate: slide.translate, easing: slide.easing }, 'the queue starts four steps of the spacing above its place, transparent, with the theme\'s default easing').toEqual({
    opacity: '0',
    translate: `0px ${-reference.distance}px`,
    easing: reference.easing
  });
});
