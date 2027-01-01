import type { Page, Route } from '@playwright/test';

type Match = string | RegExp | ((url: URL) => boolean);

/**
 * Keeps the requests the page makes from now on to the addresses that match
 * @param page - A page of the app
 * @param match - The addresses, as Playwright's routes take them
 */
export function recordRequests(page: Page, match: Match) {
  const requests: { method: string; url: URL }[] = [];

  void page.route(match, async (route) => {
    const request = route.request();

    requests.push({ method: request.method(), url: new URL(request.url()) });
    await route.fallback();
  });

  return {
    /** The requests so far, oldest first */
    get requests() {
      return [...requests];
    },
    /** Forgets them, to count only what follows */
    clear() {
      requests.length = 0;
    }
  };
}

/**
 * Holds the requests the page makes to the addresses that match, until the test releases them: a slow server, whose
 * answers the test lets through when it is ready, never a delay of a chosen length
 * @param page - A page of the app
 * @param match - The addresses, as Playwright's routes take them
 */
export async function holdRequests(page: Page, match: Match) {
  const held: Route[] = [];
  const holding = Promise.withResolvers<undefined>();
  let released = false;
  const firstHeld = Promise.withResolvers<undefined>();

  await page.route(match, async (route) => {
    if (released) {
      await route.fallback();

      return;
    }

    held.push(route);
    firstHeld.resolve(undefined);
    await holding.promise;

    try {
      await route.fallback();
    } catch {
      // The page was closed while the request was held: the test is over
    }
  });

  return {
    /** The number of requests held so far */
    get count() {
      return held.length;
    },
    /** Resolves once the page has made a request that is held */
    async whenHeld() {
      await firstHeld.promise;
    },
    /** Lets the held requests through, and the later ones too */
    release() {
      released = true;
      holding.resolve(undefined);
    }
  };
}
