import { describe, expect, it } from 'vitest';
import { groupByLength, halves, isLengthRefusal, isLengthRefusalError, learnLength, onRequestFailed } from '../src/store/dbs/api/update-split.ts';

describe('splitting the ids of an items update', () => {
  it('splits a request refused because of its length, in two halves that cover every id', () => {
    expect(isLengthRefusalError({ isAxiosError: true, response: undefined })).toBe(true);
    expect(isLengthRefusalError({ isAxiosError: true, response: { status: 414 } })).toBe(true);
    expect(isLengthRefusal(414)).toBe(true);
    expect(isLengthRefusal(undefined)).toBe(true);
    expect(onRequestFailed(250, true)).toBe('split');
    expect(halves(['a', 'b', 'c'])).toEqual([['a', 'b'], ['c']]);
  });

  it('stops at a failing request with a single id or an answer that is not a refusal', () => {
    expect(onRequestFailed(1, true)).toBe('fail');
    expect(isLengthRefusalError({ isAxiosError: true, response: { status: 500 } })).toBe(false);
    expect(isLengthRefusalError(new TypeError('not a request error'))).toBe(false);
    expect(isLengthRefusal(500)).toBe(false);
    expect(onRequestFailed(250, isLengthRefusal(500))).toBe('fail');
  });

  it('sends everything in one request while no length is known, and reuses the learned one afterwards', () => {
    const ids = Array.from({ length: 10 }, (_, i) => `id${i}`);
    const idBytes = () => 10;

    expect(groupByLength(ids, 100, idBytes)).toEqual([ids]);

    // 100 fixed bytes + 10 per id: 4 ids fit in 140 bytes
    const learned = learnLength(undefined, [140, 110], [200]);

    expect(learned).toBe(140);
    expect(groupByLength(ids, 100, idBytes, learned).map(group => group.length)).toEqual([4, 4, 2]);
  });

  it('lowers the learned length when a request of that length fails and its halves succeed', () => {
    expect(learnLength(140, [120, 100], [140])).toBe(120);
    expect(learnLength(140, [140], [])).toBe(140);
  });
});
