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
   *
   * @param itemIds - Ids of the items to update
   */
  private readonly _update = async (itemIds: string[]): Promise<void> => {
    const existingIds = await apiDb.getExistingIds(itemIds);

    if (existingIds.length) {
      const { data } = await remote.sdk.newUserApi(getLibraryApi).getItems({
        userId: remote.auth.currentUserId.value,
        ids: existingIds,
        fields: apiEnums.fields as ItemFields[],
        enableImageTypes: apiEnums.images as ImageType[],
        enableImages: true,
        enableTotalRecordCount: false
      });

      if (isArray(data.Items)) {
        await this.baseItemAdd(data.Items);
        this._notifyUpdates(existingIds, data.Items, []);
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
