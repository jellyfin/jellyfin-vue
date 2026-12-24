/// <reference lib="WebWorker" />

import type { EntityTable } from 'dexie';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { isArray } from '@jellyfin-vue/shared/validation';
import { expose } from 'comlink';
import { BaseDb, type BaseDbEntity } from '../base-db.ts';

/**
 * A request and its result, as stored in the `responses` table. For BaseItemDto based results,
 * only the ids are stored here (the items themselves are in the `items` table).
 */
export interface ApiResponse extends BaseDbEntity {
  /**
   * The name of the invoked API function
   */
  function: string;
  /**
   * The stringified parameters used to invoke the request
   */
  params: string;
  /**
   * If the returned response was an array
   */
  wasArray: boolean;
  ids: BaseItemDto['Id'][];
  /**
   * The raw result obtained from the API
   */
  rawResult?: unknown;
  /**
   * Whether the request was based on a BaseItem or not
   */
  ofBaseItem: boolean;
}

/**
 * A BaseItemDto as stored in the `items` table
 */
export interface Item extends BaseItemDto, BaseDbEntity {
  Id: string;
}

/**
 * Unchanged items are still rewritten once their write time is this old, long before they become stale
 */
const refreshTime = 86_400_000; /* 1 day in milliseconds */

/**
 * Parts of a request's result that must not be stored
 */
interface SkipCache {
  baseItem?: boolean;
  /**
   * Don't store the record that maps the request to its result
   */
  request?: boolean;
}

class ApiDatabase extends BaseDb {
  private readonly _getCachedResponse = async (funcName: string, params: string) =>
    await this.responses.where({
      function: funcName,
      params
    }).first();

  private readonly _getRequest = async (cache?: ApiResponse) => {
    if (!cache) {
      return;
    }

    if (cache.ofBaseItem) {
      const array = await this.getItemsById(cache.ids);

      return cache.wasArray ? array : array[0];
    }

    return cache.rawResult;
  };

  /**
   * Overwriting rows is expensive in IndexedDB and most refreshes return the same items, so only the items
   * that changed are written. Unchanged items are still rewritten once their write time is older than
   * `refreshTime`, so the ones that keep being fetched are never evicted as stale.
   */
  private readonly _putItems = async (items: BaseItemDto[]): Promise<void> => {
    await this.transaction('rw', this.items, async () => {
      const stored = await this.items.bulkGet(items.map(i => i.Id!));
      const records = this._stamp(items);
      const changed = records.filter((record, index) => {
        const current = stored[index];

        if (!current || record.__timestamp - current.__timestamp >= refreshTime) {
          return true;
        }

        const timestamp = record.__timestamp;

        record.__timestamp = current.__timestamp;

        const isSame = JSON.stringify(record) === JSON.stringify(current);

        record.__timestamp = timestamp;

        return !isSame;
      });

      if (changed.length) {
        await this.items.bulkPut(changed);
      }
    });
  };

  declare public responses: EntityTable<ApiResponse, 'function' | 'params'>;
  declare public items: EntityTable<Item, 'Id'>;

  /**
   * == GETTERS AND SETTERS ==
   */
  public readonly getItemById = async (id: BaseItemDto['Id']): Promise<BaseItemDto | undefined> =>
    id ? await this.items.get(id) : undefined;

  public readonly getItemsById = async (ids: BaseItemDto['Id'][]): Promise<(BaseItemDto | undefined)[]> =>
    // @ts-expect-error - TODO: Fix this upstream at SDK
    await this.items.bulkGet(ids);

  /**
   * From an array of ids, gets the ones that exist in the database
   */
  public readonly getExistingIds = async (itemIds: string[]) =>
    await this.items.where('Id').anyOf(itemIds).primaryKeys();

  public readonly getCachedRequest = async (funcName: string, params: string) =>
    this._getRequest(await this._getCachedResponse(funcName, params));

  public readonly findItems = async (searchTerm: string): Promise<BaseItemDto[]> => {
    const search = searchTerm.toLowerCase();

    if (!search) {
      return [];
    }

    const matches = (text?: string | null) => text?.toLowerCase().includes(search) === true;

    return await this.items.filter(item =>
      matches(item.Name)
      || matches(item.SortName)
      || matches(item.Overview)
      || item.Taglines?.some(tagline => matches(tagline)) === true
    ).toArray();
  };

  /**
   * == ACTIONS ==
   */
  public readonly baseItemAdd = async (item: BaseItemDto | BaseItemDto[]): Promise<void> => {
    await this._putItems(isArray(item) ? item : [item]);
  };

  /**
   * Stores the result of a request in a single transaction: its BaseItemDto's (when `ofBaseItem` is true)
   * and the record that maps the request to their ids (or to the raw result), which is what `getCachedRequest` reads.
   */
  public readonly requestAdd = async (
    funcName: string,
    params: string,
    ofBaseItem: boolean,
    result: unknown,
    skip: SkipCache = {}
  ): Promise<void> => {
    const items = ofBaseItem ? [result as BaseItemDto | BaseItemDto[]].flat() : undefined;
    const storeItems = !!items && !skip.baseItem;
    const storeRequest = !skip.request;

    if (!storeItems && !storeRequest) {
      return;
    }

    await this.transaction('rw', this.items, this.responses, async () => {
      if (storeItems) {
        await this._putItems(items);
      }

      if (storeRequest) {
        await this.responses.put({
          function: funcName,
          params,
          ofBaseItem,
          wasArray: ofBaseItem && isArray(result),
          ids: items?.map(i => i.Id) ?? [],
          rawResult: ofBaseItem ? undefined : result,
          __timestamp: Date.now()
        });
      }
    });
  };

  public readonly itemDelete = async (itemId: string): Promise<void> => {
    await this.items.delete(itemId);
    await this.responses.where('ids').anyOf(itemId).modify((response) => {
      response.ids = response.ids.filter(id => id !== itemId);
      response.__timestamp = Date.now();
    });
  };

  public constructor() {
    /**
     * Unique indexes (function and params are composite keys)
     */
    super('api', {
      responses: '&[function+params], *ids',
      items: '&Id'
    });
  }
}

const instance = new ApiDatabase();
export default instance;
export type TApiDatabase = ApiDatabase;
export type IApiDatabase = typeof instance;

expose(instance);
