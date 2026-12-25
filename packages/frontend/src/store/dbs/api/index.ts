/**
 * This store wraps the apiDb WebWorker reactively,
 * providing cached reactive references to all the API layers.
 * Those are usable through the useBaseItem and useRequest composable,
 * read their documentation for more information.
 */
import { ImageType, ItemFields, type BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api';
import { toRaw, watch } from 'vue';
import { isArray, isObj, sealed } from '@jellyfin-vue/shared/validation';
import { wrap } from 'comlink';
import { useSessionStorage } from '@vueuse/core';
import type { IApiDatabase } from './apidb.worker.ts';
import ApiDatabase from './apidb.worker.ts?worker';
import { groupByLength, halves, isLengthRefusalError, learnLength, onRequestFailed } from './update-split.ts';
import { remote } from '#/plugins/remote/index.ts';

/**
 * Contains all the enums used in the API as array constants
 */
export const apiEnums = Object.freeze({
  fields: Object.freeze(Object.values(ItemFields)),
  images: Object.freeze(Object.values(ImageType))
});

const apiDb = wrap<IApiDatabase>(new ApiDatabase());
/**
 * You need to update this array whenever a new item has been modified
 * in the database so components can subscribe to updates.
 * We use SessionStorage so it's refreshed across tabs.
 *
 * TODO: Simplify this once PWA is implemented, perhaps switch to
 * BroadcastChannel
 */
export const lastUpdatedIds = useSessionStorage<string[]>('lastUpdatedIds', [], { shallow: true });

/**
 * Receives the items that were updated in the database (as fetched from the server) and the ids of the deleted ones
 */
export type ItemsChangedListener = (updated: BaseItemDto[], deletedIds: string[]) => void;

/**
 * Length (in bytes of the request line) of the longest `getItems` request that a server accepted after refusing a longer
 * one, per server, for the session. Later updates split their ids up front to that length.
 */
const learnedLengths = new Map<string, number>();

/**
 * Measures the request line (method, target and version) of a `getItems` request with the given ids, in bytes. The
 * length is measured on the full URL (a superset of the request line: HTTP/2 counts the scheme and the authority too).
 * Each id costs its own encoded length, as the SDK repeats array parameters.
 *
 * @param params - Other parameters of the request, the same that will be sent with the ids
 */
function measureRequests(params: Record<string, unknown>) {
  const encoder = new TextEncoder();
  const query = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    const values = isArray(value) ? value : [value];

    for (const item of values) {
      if (item !== undefined && item !== null) {
        query.append(key, String(item));
      }
    }
  }

  const bytes = (text: string) => encoder.encode(text).length;
  const fixedBytes = bytes(`GET ${remote.sdk.api!.getUri('/Items')}?${query.toString()} HTTP/1.1`);
  const idBytes = (id: string) => bytes(`&${new URLSearchParams({ ids: id }).toString()}`);

  return {
    fixedBytes,
    idBytes,
    requestBytes: (ids: string[]) => fixedBytes + ids.reduce((total, id) => total + idBytes(id), 0)
  };
}

/**
 * == CLASS CONSTRUCTOR ==
 */
@sealed
class ApiStore {
  private readonly _itemsChangedListeners = new Set<ItemsChangedListener>();
  private readonly _notifyUpdates = (ids: string[], updated: BaseItemDto[], deletedIds: string[]) => {
    lastUpdatedIds.value = ids;

    for (const listener of this._itemsChangedListeners) {
      listener(updated, deletedIds);
    }
  };

  /**
   * Updates the items in the store.
   * All the ids go in a single request. If the server refuses it because of its length (a 414, or no response at all
   * as that answer has no CORS headers), the ids are sent as two halves, and only what fails is split again, as a
   * socket frame can carry any number of ids (for example, after a library scan). The longest request accepted after
   * a split is remembered per server, so next updates are split to that length up front.
   *
   * @param itemIds - Ids of the items to update
   */
  private readonly _update = async (itemIds: string[]): Promise<void> => {
    const existingIds = await apiDb.getExistingIds(itemIds);

    if (existingIds.length) {
      const params = {
        userId: remote.auth.currentUserId.value,
        fields: apiEnums.fields as ItemFields[],
        enableImageTypes: apiEnums.images as ImageType[],
        enableImages: true,
        enableTotalRecordCount: false
      };
      const server = remote.sdk.api!.basePath;
      const sizes = measureRequests(params);
      const succeeded: number[] = [];
      const refused: number[] = [];
      let failed = false;
      const request = async (ids: string[]): Promise<BaseItemDto[] | undefined> => {
        const bytes = sizes.requestBytes(ids);

        try {
          const { data } = await remote.sdk.newUserApi(getLibraryApi).getItems({ ...params, ids });

          succeeded.push(bytes);

          return data.Items;
        } catch (error) {
          const refusal = isLengthRefusalError(error);

          if (failed || onRequestFailed(ids.length, refusal) === 'fail') {
            failed = true;

            throw error;
          }

          refused.push(bytes);

          const [first, second] = halves(ids);
          const firstItems = await request(first);
          const secondItems = await request(second);

          return firstItems && secondItems ? [...firstItems, ...secondItems] : undefined;
        }
      };
      const responses = await Promise.all(
        groupByLength(existingIds, sizes.fixedBytes, sizes.idBytes, learnedLengths.get(server)).map(ids => request(ids))
      );
      const length = learnLength(learnedLengths.get(server), succeeded, refused);

      if (length !== undefined) {
        learnedLengths.set(server, length);
      }

      if (responses.every(items => isArray(items))) {
        const items = responses.flat();

        await this.baseItemAdd(items);
        this._notifyUpdates(existingIds, items, []);
      }
    }
  };

  /* We add a call to lastUpdatedIds inside the getters so dependencies are tracked */
  /* eslint-disable @typescript-eslint/no-unused-expressions */
  /**
   * == GETTERS AND SETTERS ==
   */
  public readonly getItemById: IApiDatabase['getItemById']
    = async (...args) => {
      lastUpdatedIds.value;

      // @ts-expect-error - Incorrect inference by TypeScript
      return await apiDb.getItemById(...args.map(a => toRaw(a)));
    };

  public readonly getItemsById: IApiDatabase['getItemsById']
    = async (...args) => {
      lastUpdatedIds.value;

      // @ts-expect-error - Incorrect inference by TypeScript
      return await apiDb.getItemsById(...args.map(a => toRaw(a)));
    };

  public readonly getCachedRequest: IApiDatabase['getCachedRequest']
    = async (...args) => {
      lastUpdatedIds.value;

      // @ts-expect-error - Incorrect inference by TypeScript
      return await apiDb.getCachedRequest(...args.map(a => toRaw(a)));
    };

  public readonly findItems: IApiDatabase['findItems']
    = async (...args) => {
      lastUpdatedIds.value;

      // @ts-expect-error - Incorrect inference by TypeScript
      return await apiDb.findItems(...args.map(a => toRaw(a)));
    };
  /* eslint-enable @typescript-eslint/no-unused-expressions */

  /**
   * == ACTIONS ==
   */
  public readonly baseItemAdd = apiDb.baseItemAdd;
  public readonly requestAdd = apiDb.requestAdd;

  /**
   * Subscribes to the changes of the stored items (websocket updates and deletions), once they're written.
   * The listener receives the changes themselves, so no database read is needed.
   *
   * @returns A function that removes the listener
   */
  public readonly onItemsChanged = (listener: ItemsChangedListener): (() => void) => {
    this._itemsChangedListeners.add(listener);

    return () => {
      this._itemsChangedListeners.delete(listener);
    };
  };

  public readonly itemDelete = async (itemId: string): Promise<void> => {
    await remote.sdk.newUserApi(getLibraryApi).deleteItem({
      itemId
    });
    await apiDb.itemDelete(itemId);
    this._notifyUpdates([itemId], [], [itemId]);
  };

  public constructor() {
    watch(
      remote.socket.message,
      async () => {
        if (!remote.socket.message.value) {
          return;
        }

        const { MessageType, Data } = remote.socket.message.value;

        if (!Data || !isObj(Data)) {
          return;
        }

        if (
          MessageType === 'LibraryChanged'
          && 'ItemsUpdated' in Data
          && isArray(Data.ItemsUpdated)
        ) {
          await this._update(Data.ItemsUpdated);
        } else if (
          MessageType === 'UserDataChanged'
          && 'UserDataList' in Data
          && isArray(Data.UserDataList)
        ) {
          await this._update(Data.UserDataList.map(userData => userData.ItemId));
        }
      }
    );
  }
}

export const apiStore = new ApiStore();
