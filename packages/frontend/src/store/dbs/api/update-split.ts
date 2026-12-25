import { isNumber, isObj } from '@jellyfin-vue/shared/validation';

/**
 * Pure rules to split the ids of an items update when the server refuses a request because of its length.
 * Nothing here knows the server's limit: it is learned from what the server accepts and refuses.
 */

/**
 * Whether a failed request means the server may have refused its length: the server answered 414 URI Too Long, or
 * there was no response at all (the 414 of Jellyfin's web server carries no CORS headers, so a browser on another
 * origin hides it and reports a network error). Any other answer is a real failure of the request.
 *
 * @param status - HTTP status of the response, undefined if there was none
 */
export function isLengthRefusal(status: number | undefined): boolean {
  return status === undefined || status === 414;
}

/**
 * Same as {@link isLengthRefusal} for the error a request threw. Only errors of Axios (the HTTP client of the SDK) can be
 * a refusal, and their response is undefined when there was none.
 */
export function isLengthRefusalError(error: unknown): boolean {
  if (!isObj(error) || !('isAxiosError' in error) || error.isAxiosError !== true) {
    return false;
  }

  const response = 'response' in error && isObj(error.response) ? error.response : undefined;

  return isLengthRefusal(response && 'status' in response && isNumber(response.status) ? response.status : undefined);
}

/**
 * What to do with a request that failed: split its ids in two halves, only if the server may have refused its length
 * and there is more than one id. A request with a single id that fails is a real failure (for example, the server is
 * down), so the split stops there.
 *
 * @param idsCount - Number of ids the failed request carried
 * @param refusal - Whether the failure may be a refusal because of the length, see {@link isLengthRefusal}
 */
export function onRequestFailed(idsCount: number, refusal: boolean): 'split' | 'fail' {
  return refusal && idsCount > 1 ? 'split' : 'fail';
}

/**
 * Splits a list in two halves, the first one being the larger if the length is odd
 */
export function halves<T>(list: T[]): [T[], T[]] {
  const middle = Math.ceil(list.length / 2);

  return [list.slice(0, middle), list.slice(middle)];
}

/**
 * Groups ids so the request line of each group is at most `limit` bytes. Without limit, there is a single group.
 * A group has at least one id, even if it doesn't fit by itself.
 *
 * @param ids - Ids to group
 * @param fixedBytes - Bytes of the request line without any id
 * @param idBytes - Bytes each id adds to the request line
 * @param limit - Maximum bytes of a request line, if known
 */
export function groupByLength(ids: string[], fixedBytes: number, idBytes: (id: string) => number, limit?: number): string[][] {
  if (limit === undefined) {
    return [ids];
  }

  const groups: string[][] = [];
  let group: string[] = [];
  let used = fixedBytes;

  for (const id of ids) {
    const bytes = idBytes(id);

    if (group.length > 0 && used + bytes > limit) {
      groups.push(group);
      group = [];
      used = fixedBytes;
    }

    group.push(id);
    used += bytes;
  }

  groups.push(group);

  return groups;
}

/**
 * Length (in bytes of the request line) to split by in the next updates: the longest request that succeeded after a
 * split. It's lowered when a request of the current length fails and its halves succeed. Nothing changes if no
 * request of the update was refused.
 *
 * @param current - Length known so far, undefined if the server never refused a request
 * @param succeeded - Lengths of the requests of the update that succeeded
 * @param refused - Lengths of the requests of the update that were refused and then split
 */
export function learnLength(current: number | undefined, succeeded: number[], refused: number[]): number | undefined {
  if (refused.length === 0) {
    return current;
  }

  const shortestRefused = Math.min(...refused);
  const longestAccepted = Math.max(...succeeded.filter(bytes => bytes < shortestRefused));

  if (!Number.isFinite(longestAccepted)) {
    return current;
  }

  return current === undefined || current >= shortestRefused ? longestAccepted : Math.max(current, longestAccepted);
}
