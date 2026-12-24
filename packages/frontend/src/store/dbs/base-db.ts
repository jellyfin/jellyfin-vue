import Dexie from 'dexie';
import type { ArrayTail } from 'type-fest';

/**
 * Fields that BaseDb adds to every record it stores
 */
export interface BaseDbEntity {
  /**
   * Time of the last write (ms since epoch). It's indexed and used to evict stale records.
   */
  __timestamp: number;
}

const staleTime = 604_800_000; /* 1 week in milliseconds */

/**
 * Delete items that are older than the stale time
 */
async function deleteStale(db: Dexie, table: string): Promise<void> {
  const count = await db.table(table)
    .where('__timestamp')
    .belowOrEqual(Date.now() - staleTime)
    .delete();

  console.log(`[Jellyfin] Cleared ${count} items from ${db.name}.${table}`);
}

export abstract class BaseDb extends Dexie {
  protected readonly _createWriteTransaction
    = (...args: ArrayTail<Parameters<typeof this.transaction>>) =>
      this.transaction('rw!', ...args);

  /**
   * Sets the current time as the write time of the given records: every write must refresh it, since stale records are evicted by it.
   * They're modified in place to avoid copying them, so only pass objects owned by the database (like the clones a worker receives).
   */
  protected readonly _stamp = <T extends object>(records: T[]): (T & BaseDbEntity)[] => {
    const now = Date.now();

    for (const record of records) {
      (record as T & BaseDbEntity).__timestamp = now;
    }

    return records as (T & BaseDbEntity)[];
  };

  public readonly deleteStaleRecords = () =>
    // @ts-expect-error - TODO: Fix this upstream at type-fest
    this._createWriteTransaction(this.tables, async () => {
      for (const table of this.tables) {
        await deleteStale(this, table.name);
      }
    });

  public readonly clearAll = async () =>
    // @ts-expect-error - TODO: Fix this upstream at type-fest
    this._createWriteTransaction(this.tables, async () => {
      for (const table of this.tables) {
        await this.table(table.name).clear();
      }
    });

  public constructor(name: string, schema: Record<string, string>, version = 1) {
    super(name, { cache: 'disabled', allowEmptyDB: true });

    const stores: Record<string, string> = {};

    for (const [table, keys] of Object.entries(schema)) {
      stores[table] = `${keys},__timestamp`;
    }

    this.version(version).stores(stores);

    globalThis.setTimeout(() => {
      void this.deleteStaleRecords();
    }, 30_000);
  }
}
