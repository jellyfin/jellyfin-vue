import type { Page } from '@playwright/test';

interface HeldRouteTransitions {
  held: Animation[];
  started: Promise<void>;
  stop: () => void;
}

const heldKey = '__e2eHeldRouteTransitions';

/**
 * Holds the page changes' transitions, whatever the theme's durations are: a transition of the element a page change runs
 * its Vue transition on (the page's wrapper, the element that fills the screen's height) is paused as it starts, so the test
 * acts while the old page is still shown. They are CSSTransitions, controlled through `getAnimations()`.
 * @param page - A page of the app
 */
export async function holdRouteTransitions(page: Page) {
  await page.evaluate((key) => {
    const scope = globalThis as unknown as Record<string, HeldRouteTransitions | undefined>;

    scope[key]?.stop();

    const started = Promise.withResolvers<undefined>();
    const held: Animation[] = [];
    const listener = (event: TransitionEvent) => {
      const target = event.target;

      if (!(target instanceof HTMLElement) || !target.classList.contains('uno-h-full')) {
        return;
      }

      for (const animation of target.getAnimations()) {
        if (!(animation instanceof CSSTransition) || animation.transitionProperty !== event.propertyName) {
          continue;
        }

        animation.pause();
        held.push(animation);
      }

      started.resolve(undefined);
    };

    document.addEventListener('transitionrun', listener, { capture: true });
    scope[key] = { held, started: started.promise, stop: () => document.removeEventListener('transitionrun', listener, { capture: true }) };
  }, heldKey);

  return {
    /** Resolves once a page change has started a transition, which is held */
    async started() {
      await page.evaluate(key => (globalThis as unknown as Record<string, HeldRouteTransitions>)[key]!.started, heldKey);
    },
    /** Finishes the held transitions, and stops holding: the following ones run */
    async finish() {
      await page.evaluate((key) => {
        const state = (globalThis as unknown as Record<string, HeldRouteTransitions>)[key]!;

        state.stop();

        for (const animation of state.held) {
          animation.finish();
        }

        state.held.length = 0;
      }, heldKey);
    }
  };
}
