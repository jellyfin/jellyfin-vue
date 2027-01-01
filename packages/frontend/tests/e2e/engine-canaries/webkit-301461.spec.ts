import { expect, test } from '@jellyfin-vue/e2e/fixtures';

/*
 * Engine canary of WebKit bug 301461 (https://bugs.webkit.org/show_bug.cgi?id=301461), on a minimal page: the workaround
 * of JMenu's opening animation is in place for as long as this one stays green.
 */

/**
 * The page: a popover placed at its anchor with position-try-fallbacks, with the transition the app's menus have
 * (opacity, translate and scale, and display and overlay as discrete properties), and its opening animation as JMenu
 * starts it: a Web Animation from its first layout, after the transitions the popover started are cancelled, and
 * cancelled when it finishes. The page has no workaround: no transition property is set while the animation runs.
 */
const page = `<!doctype html>
<html><head><style>
  body { margin: 0; }
  #anchor { anchor-name: --anchor; position: absolute; left: 300px; top: 40px; width: 120px; height: 36px; padding: 0; border: 0; }
  #menu {
    margin: 0; padding: 0; border: 0; width: 220px; height: 200px; overflow: hidden;
    position-anchor: --anchor; position-area: block-end span-inline-end; position-try-fallbacks: flip-block, flip-inline;
    transition-property: opacity, translate, scale, rotate, display, overlay !important;
    transition-duration: 200ms !important;
    transition-timing-function: cubic-bezier(0, 0, 0.2, 1) !important;
    transition-behavior: allow-discrete;
  }
  #menu:not(:popover-open) { opacity: 0; translate: 0 -16px; scale: 0.5; }
  @starting-style { #menu:popover-open { opacity: 0; translate: 0 -16px; scale: 0.5; } }
</style></head>
<body><button id="anchor">anchor</button><span id="menu" popover></span></body></html>`;

test('WebKit restarts the opacity, scale and translate transitions of a popover placed with position-try-fallbacks as its opening animation ends', { tag: '@engine-canary' }, async ({ page: browserPage, browserName }) => {
  await browserPage.setContent(page);

  /*
   * Opens the popover and reads what transitions it started once its opening animation has ended and the page has drawn
   * two frames since. Nothing reads the popover's style while the animation runs.
   */
  const restarted = await browserPage.evaluate(async () => {
    const menu = document.querySelector<HTMLElement>('#menu')!;
    const restarts: string[] = [];
    const finished = Promise.withResolvers<undefined>();
    let animated = false;

    // Transitions of these properties that start after the animation has started: the ones the browser restarts
    menu.addEventListener('transitionrun', (event) => {
      if (animated && ['opacity', 'scale', 'translate'].includes(event.propertyName)) {
        restarts.push(event.propertyName);
      }
    });

    const observer = new ResizeObserver(() => {
      observer.disconnect();

      for (const animation of menu.getAnimations()) {
        if (animation instanceof CSSTransition) {
          animation.cancel();
        }
      }

      animated = true;

      const animation = menu.animate([
        { opacity: 0, translate: '0 -16px', scale: '0.5' },
        { opacity: 1, translate: '0 0', scale: '1' }
      ], { duration: 200, easing: 'cubic-bezier(0, 0, 0.2, 1)' });

      animation.addEventListener('finish', () => {
        animation.cancel();
        finished.resolve(undefined);
      }, { once: true });
    });

    menu.addEventListener('beforetoggle', (event) => {
      if (event.newState === 'open') {
        observer.observe(menu);
      }
    });
    menu.showPopover();
    await finished.promise;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    return restarts;
  });

  // WebKit (27.2, 2413) still does; the other engines never did
  const restarts = restarted.length > 0;

  expect(restarts, browserName === 'webkit'
    ? 'Engine fixed: WebKit 301461: remove the workaround of JMenu\'s opening animation (its inline transition-property while the menu is open) and this test'
    : `${browserName} restarts the transitions of a popover as its opening animation ends`).toBe(browserName === 'webkit');
});
