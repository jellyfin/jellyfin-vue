import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { openLibraryCard, titleLink, toolbarButton } from './helpers/library.ts';

/*
 * The pages' transitions take the theme's duration; every other transition takes half of it, so menus and overlays stay
 * quicker than the pages.
 */

const recordersKey = '__e2eTransitionDurations';

interface Recorders {
  /** The durations (as CSS times) the pages' wrappers (`main`'s grandchildren) get with the classes of their transitions */
  pages: string[];
  /** The durations (ms) of the Web Animations started on a menu (a popover, or Vuetify's overlay) */
  menuAnimations: number[];
}

/** A CSS time (`0.15s`, `150ms`) in milliseconds, or the first of a list of them */
function ms(times: string) {
  const [time = ''] = times.split(',', 1);
  const value = time.trim();

  return Math.round(value.endsWith('ms') ? Number(value.slice(0, -2)) : Number(value.slice(0, -1)) * 1000);
}

test('page transitions take the theme\'s duration and every other transition takes half of it', async ({ app, libraryId, mediaItem }) => {
  const item = mediaItem('library-movie-18');
  const card = await openLibraryCard(app, libraryId('movies'), item.Name ?? '');

  // What the pages' transitions and the menus' animations last, kept as they start (from the classes and the animations, not from the transition events, which a browser may not send when the page is slow to draw)
  await app.evaluate((key) => {
    const recorders: Recorders = { pages: [], menuAnimations: [] };
    const original: Element['animate'] = Reflect.get(Element.prototype, 'animate');

    Object.defineProperty(globalThis, key, { value: recorders });
    Element.prototype.animate = new Proxy(original, {
      apply(animate, element: Element, args: Parameters<Element['animate']>) {
        const animation: Animation = Reflect.apply(animate, element, args);
        const duration = (animation.effect as KeyframeEffect).getTiming().duration;

        if (element.matches('[popover], .v-overlay__content') && typeof duration === 'number') {
          recorders.menuAnimations.push(duration);
        }

        return animation;
      }
    });

    // A page's wrapper gets the classes of its transition as the page leaves or enters (JTransition's `!uno-transition-<name>`, but for the hidden state's)
    new MutationObserver((records) => {
      for (const { target } of records) {
        if (target instanceof HTMLElement && target.parentElement?.parentElement === document.querySelector('main')
          && [...target.classList].some(name => name.startsWith('!uno-transition-') && name !== '!uno-transition-hidden')) {
          recorders.pages.push(getComputedStyle(target).transitionDuration);
        }
      }
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
  }, recordersKey);

  const theme = ms(await app.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--j-theme-transition-duration')));

  expect(theme, 'the theme has a transition duration').toBeGreaterThan(0);

  // A card's overlay, shown while the pointer is over the card
  await card.hover();

  const overlay = ms(await card.locator('.uno-transition-opacity.uno-opacity-0').first().evaluate(element => getComputedStyle(element).transitionDuration));

  // An element with the shared transition class, inside the page: the pages' duration isn't inherited by it
  const shared = ms(await app.getByRole('main').evaluate((main) => {
    const probe = document.createElement('div');

    probe.className = '!uno-transition-fade';
    main.firstElementChild?.firstElementChild?.append(probe);

    const duration = getComputedStyle(probe).transitionDuration;

    probe.remove();

    return duration;
  }));

  // A menu: its own transition's duration, and the one of the animation that opens it
  await toolbarButton(app, 'sort').click();

  const menuElement = app.locator('[popover]:popover-open:has(.v-list-item), .v-overlay--active .v-overlay__content').first();

  await expect(menuElement).toBeVisible();

  const menu = ms(await menuElement.evaluate(element => getComputedStyle(element).transitionDuration));

  await expect.poll(() => app.evaluate(key => (globalThis as unknown as Record<string, Recorders>)[key]!.menuAnimations.length, recordersKey), { message: 'the menu starts its opening animation' }).toBeGreaterThan(0);
  await app.keyboard.press('Escape');
  await expect(menuElement).toBeHidden();

  // A page change: a click on a card's title opens the item's page, which the wrappers of both pages transition
  await app.mouse.move(1, 1);
  await titleLink(app, card, item.Name ?? '').click();
  await expect(app.getByRole('heading', { level: 1, name: item.Name ?? '', exact: true })).toBeVisible();

  // The page change ends with the classes of its transitions gone from the wrappers
  await expect.poll(() => app.evaluate(key => (globalThis as unknown as Record<string, Recorders>)[key]!.pages.length, recordersKey), { message: 'the page change gives its wrappers the classes of a transition' }).toBeGreaterThan(0);
  await expect(app.getByRole('main').locator(':scope > * > [class*="!uno-transition-"]')).toHaveCount(0);

  const { pages, menuAnimations } = await app.evaluate(key => ({ ...(globalThis as unknown as Record<string, Recorders>)[key]! }), recordersKey);

  const [menuAnimation = 0] = menuAnimations;

  expect({ pages: [...new Set(pages.map(duration => ms(duration)))], overlay, shared, menu, menuAnimation }, 'the pages take the theme\'s duration, the overlays and menus half of it (ms)').toEqual({
    pages: [theme],
    overlay: theme / 2,
    shared: theme / 2,
    menu: theme / 2,
    menuAnimation: theme / 2
  });
});
