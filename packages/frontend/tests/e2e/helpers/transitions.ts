import type { Page } from '@playwright/test';

interface HeldTransitions {
  held: Animation[];
  started: Promise<void>;
  stop: () => void;
}

const heldKey = '__e2eHeldTransitions';

/**
 * Holds the page changes' transitions: every transition of a page (its leaving or entering, which take the theme's whole
 * duration) is paused as it starts, so the test acts while the old page is still shown. They are CSSTransitions of the
 * page's wrapper, controlled through `getAnimations()`.
 * @param page - A page of the app
 * @returns `started` resolves once a transition is held; `finish` finishes the held ones and lets the following run
 */
export async function holdPageTransitions(page: Page) {
  await page.evaluate((key) => {
    const scope = globalThis as unknown as Record<string, HeldTransitions | undefined>;

    scope[key]?.stop();

    const started = Promise.withResolvers<undefined>();
    const held: Animation[] = [];
    const listener = (event: TransitionEvent) => {
      const target = event.target;

      // The page's wrapper is the element that takes the theme's whole duration for its transitions (the rest take half of it)
      if (target instanceof HTMLElement && target.className.includes('--j-transition-duration:var(--j-theme-transition-duration)')) {
        for (const animation of target.getAnimations()) {
          if (!(animation instanceof CSSTransition) || animation.transitionProperty !== event.propertyName) {
            continue;
          }

          animation.pause();
          held.push(animation);
        }

        started.resolve(undefined);
      }
    };

    document.addEventListener('transitionrun', listener, { capture: true });
    scope[key] = { held, started: started.promise, stop: () => document.removeEventListener('transitionrun', listener, { capture: true }) };
  }, heldKey);

  return {
    /** Resolves once the page change has started a transition, which is held */
    async started() {
      await page.evaluate(key => (globalThis as unknown as Record<string, HeldTransitions>)[key]!.started, heldKey);
    },
    /** Finishes the held transitions, and stops holding: the following ones run */
    async finish() {
      await page.evaluate((key) => {
        const state = (globalThis as unknown as Record<string, HeldTransitions>)[key]!;

        state.stop();

        for (const animation of state.held) {
          animation.finish();
        }

        state.held.length = 0;
      }, heldKey);
    }
  };
}
