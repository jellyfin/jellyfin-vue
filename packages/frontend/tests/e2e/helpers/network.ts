import type { Page } from '@playwright/test';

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
