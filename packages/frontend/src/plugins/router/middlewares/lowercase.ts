import type { NavigationGuardReturn, RouteLocationNormalized } from 'vue-router';

/**
 * Redirects any path with uppercase letters to its lowercase version, so every page has a single URL.
 *
 * Percent-encoded sequences are kept as they are: changing the case of their hex digits doesn't
 * change the path, and vue-router could normalize them back, causing an endless redirect.
 */
export function lowercaseGuard(
  to: RouteLocationNormalized
): NavigationGuardReturn {
  const path = to.path.replaceAll(/%[\da-f]{2}|[A-Z]+/gi, match =>
    match.startsWith('%') ? match : match.toLowerCase()
  );

  if (path !== to.path) {
    return {
      path,
      query: to.query,
      hash: to.hash,
      replace: true
    };
  }
}
