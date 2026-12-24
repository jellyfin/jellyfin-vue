import type { Api } from '@jellyfin/sdk';
import type { BaseItemDto, BaseItemDtoQueryResult } from '@jellyfin/sdk/lib/generated-client';
import { isCancel, type AxiosResponse, type RawAxiosRequestConfig } from 'axios';
import { deepEqual } from 'fast-equals';
import {
  computed,
  effectScope,
  getCurrentScope,
  isRef,
  onScopeDispose,
  shallowRef,
  toValue,
  unref,
  watch,
  type ComputedRef,
  type EffectScope,
  type MaybeRef,
  type MaybeRefOrGetter,
  type Ref
} from 'vue';
import type { IsEqual, Exact, Writable } from 'type-fest';
import { createGlobalState } from '@vueuse/core';
import { isArray, isAxiosError, isFunc, isNil, isObj } from '@jellyfin-vue/shared/validation';
import i18next from 'i18next';
import { useLoading } from '#/composables/use-loading.ts';
import { useSnackbar } from '#/composables/use-snackbar.ts';
import { remote } from '#/plugins/remote/index.ts';
import { isConnectedToServer } from '#/store/index.ts';
import { apiEnums, apiStore } from '#/store/dbs/api/index.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyFunc = (...args: any[]) => any;
type ApiFactory<T> = (api: Api) => T;
type OmittedKeys = 'fields' | 'userId' | 'enableImages' | 'enableTotalRecordCount' | 'enableImageTypes';
type RequestArgs<F extends AnyFunc> = F extends (...args: infer P) => any
  ? { [I in keyof P]: BetterOmit<Writable<P[I]>, OmittedKeys> }
  : never;
type ParametersAsGetters<F extends AnyFunc> = F extends (...args: infer P) => any
  ? { [I in keyof P]: () => BetterOmit<Writable<P[I]>, OmittedKeys> }
  : never;
/**
 * The getters with the keys that the method doesn't accept typed as never (excess property protection)
 */
type ExactGetters<F extends AnyFunc, U> = {
  [I in keyof U]: U[I] extends () => infer V ? () => Exact<RequestArgs<F>[I & keyof RequestArgs<F>], V> : U[I]
};
type ResponseData<F extends AnyFunc> = Awaited<ReturnType<F>> extends AxiosResponse<infer U> ? U : never;
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * If the response contains an Items (usually the *QueryResult ones) property, we return the value of Items instead of the whole response,
 * so we return the appropiate type for it. We also remove null and undefined since we already check for that
 * in the runtime logic.
 */
type ExtractItems<R> = R extends { Items?: infer U } ? U extends (infer V)[] ? NonNullable<V>[] : never : R;
/**
 * What `useBaseItem` returns for a response of type R: BaseItemDto or BaseItemDto[]. Never if R is not BaseItemDto based.
 */
type BaseItemOf<R> = IsEqual<R, BaseItemDto> extends true ? BaseItemDto
  : IsEqual<R, BaseItemDtoQueryResult> extends true ? BaseItemDto[]
    : IsEqual<R, BaseItemDto[]> extends true ? BaseItemDto[]
      : never;
/**
 * Members of the union R that `useBaseItem` can't handle, and members that `useApi` can't handle
 */
type NotBaseItem<R> = R extends unknown ? [BaseItemOf<R>] extends [never] ? R : never : never;
type OfBaseItem<R> = R extends unknown ? [BaseItemOf<R>] extends [never] ? never : R : never;
/**
 * The data that `useBaseItem` / `useApi` return for the response type R.
 * R is an union when the request getter returns requests to different endpoints: every member is mapped,
 * and the data is never if any of them can't be handled by the composable.
 */
type BaseItemData<R> = [NotBaseItem<R>] extends [never] ? R extends unknown ? BaseItemOf<R> : never : never;
type ApiData<R> = [OfBaseItem<R>] extends [never] ? R extends unknown ? ExtractItems<R> : never : never;

/**
 * Brand of the response data type of an ApiRequest. It only exists at the type level.
 */
declare const responseData: unique symbol;

/**
 * A request to an API method, built with {@link apiRequest}
 */
export interface ApiRequest<R = unknown> {
  readonly api: ApiFactory<unknown>;
  readonly method: PropertyKey;
  readonly args: readonly unknown[];
  /**
   * The type of the response's data. Never present at runtime
   */
  readonly [responseData]?: R;
}

type RequestData<Q> = Q extends ApiRequest<infer R> ? R : never;

/**
 * Builds a request to an API method, checking its arguments against the method's parameters
 * (except the ones that the composables always set, see `OmittedKeys`).
 *
 * Meant to be returned from the request getter of {@link useBaseItem} and {@link useApi}
 * when the endpoint itself depends on reactive state:
 *
 * ```ts
 * const { data } = await useBaseItem(() => isPerson.value
 *   ? apiRequest(getPersonApi, 'getPersons', { parentId: id.value })
 *   : apiRequest(getLibraryApi, 'getItems', { parentId: id.value, recursive: true }));
 * ```
 */
export function apiRequest<T extends Record<K, AnyFunc>, K extends keyof T>(
  api: ApiFactory<T>,
  method: K,
  ...args: RequestArgs<T[K]>
): ApiRequest<ResponseData<T[K]>> {
  return { api, method, args };
}

interface ReturnPayload<D> {
  loading: Ref<boolean | undefined>;
  data: ComputedRef<D>;
}

interface SkipCacheOps {
  baseItem?: boolean;
  request?: boolean;
}

interface ComposableOps<S extends SkipCacheOps = BetterOmit<SkipCacheOps, 'baseItem'>> {
  globalLoading?: boolean;
  skipCache?: S;
  signal?: AbortSignal;
}

type BaseItemComposableOps = ComposableOps<SkipCacheOps>;

/**
 * An execution of the instance's request
 */
interface Execution {
  readonly request: ApiRequest;
  readonly funcName: string;
  readonly key: string;
  /**
   * Aborted when a newer execution supersedes this one
   */
  readonly controller: AbortController;
  /**
   * Aborted when this execution is superseded or the instance is disposed
   */
  readonly signal: AbortSignal;
  /**
   * Resolves to whether there's cached data for the key (undefined if the cache is skipped)
   */
  cached?: Promise<boolean>;
  /**
   * Data for this execution's key is shown (from the cache or from the network)
   */
  shown: boolean;
}

/**
 * == SHARED DISPATCHERS ==
 * A single subscription each, created lazily, that dispatches to the live instances.
 */
type ItemsPatcher = (updated: ReadonlyMap<string, BaseItemDto>, deleted: ReadonlySet<string>) => void;

const itemsPatchers = new Set<ItemsPatcher>();
const reconnectListeners = new Set<() => void>();
/**
 * Global states run once, in a detached effect scope (so the watcher doesn't belong
 * to the component that happens to create it)
 */
const subscribeToItemChanges = createGlobalState(() => {
  apiStore.onItemsChanged((updated, deletedIds) => {
    if (!itemsPatchers.size) {
      return;
    }

    const byId = new Map<string, BaseItemDto>();

    for (const item of updated) {
      if (item.Id) {
        byId.set(item.Id, item);
      }
    }

    const deleted = new Set(deletedIds);

    for (const patch of itemsPatchers) {
      patch(byId, deleted);
    }
  });
});
const watchReconnection = createGlobalState(() => {
  watch(isConnectedToServer, (connected, wasConnected) => {
    if (connected && !wasConnected) {
      /**
       * Listeners remove themselves when they run (safe while iterating a Set). They only
       * register again asynchronously, after a failed retry, so this loop always ends.
       */
      for (const listener of reconnectListeners) {
        listener();
      }
    }
  });
});

/**
 * Registers a function that patches an instance's data when the stored items change
 * (websocket updates and deletions). No database read is needed: the changes come with the notification.
 */
function onItemsChanged(patcher: ItemsPatcher): () => void {
  subscribeToItemChanges();
  itemsPatchers.add(patcher);

  return () => itemsPatchers.delete(patcher);
}

/**
 * Registers a function that runs when the connection to the server is back
 */
function onReconnect(listener: () => void): () => void {
  watchReconnection();
  reconnectListeners.add(listener);

  return () => reconnectListeners.delete(listener);
}

/**
 * Returns the array with the updated items replaced and the deleted ones removed.
 * A new array is only created if something matched.
 */
function patchArray(data: unknown[], updated: ReadonlyMap<string, BaseItemDto>, deleted: ReadonlySet<string>): unknown[] {
  let patched: unknown[] | undefined;

  for (const [index, item] of data.entries()) {
    const id = (item as BaseItemDto | undefined)?.Id;

    if (!id || (!deleted.has(id) && !updated.has(id))) {
      patched?.push(item);
      continue;
    }

    patched ??= data.slice(0, index);

    if (!deleted.has(id)) {
      patched.push(updated.get(id));
    }
  }

  return patched ?? data;
}

/**
 * Returns the data with the changes applied: the same data if nothing matched.
 * A single item that was deleted is left as is.
 */
function patchItems(data: unknown, updated: ReadonlyMap<string, BaseItemDto>, deleted: ReadonlySet<string>): unknown {
  if (isArray(data)) {
    return patchArray(data, updated, deleted);
  }

  const id = isObj(data) ? (data as BaseItemDto).Id : undefined;

  return (id ? updated.get(id) : undefined) ?? data;
}

/**
 * Adds to the request's arguments the parameters that the composables always set and the abort signal.
 *
 * SDK methods are either `method(requestParameters, options)` or, if the endpoint has no parameters,
 * `method(options)`. Generated methods only read the known keys of `requestParameters`,
 * so the extra keys of the first object never reach the query string or the body, while for parameterless
 * endpoints they are spread into the axios config (where only `signal` is meaningful).
 */
function toSdkArgs({ args }: ApiRequest, signal: AbortSignal | undefined): unknown[] {
  const [params, options, ...rest] = args;
  const userId = remote.auth.currentUserId.value;

  return [
    {
      ...(params as object | undefined),
      ...(userId && { userId }),
      fields: apiEnums.fields,
      enableUserData: true,
      enableImageTypes: apiEnums.images,
      enableImages: true,
      enableTotalRecordCount: false,
      ...(signal && { signal })
    },
    signal ? { ...(options as RawAxiosRequestConfig | undefined), signal } : options,
    ...rest
  ];
}

/**
 * Performs the request through the SDK. Returns its data (the `Items` of query results), or undefined if empty.
 */
async function fetchData(request: ApiRequest, signal: AbortSignal | undefined): Promise<unknown> {
  const instance = remote.sdk.newUserApi(request.api) as Record<PropertyKey, (...args: unknown[]) => Promise<AxiosResponse<unknown>>>;
  const { data } = await instance[request.method]!(...toSdkArgs(request, signal));

  if (isNil(data) || data === '') {
    return;
  }

  return isObj(data) && 'Items' in data && isArray(data.Items) ? data.Items : data;
}

/**
 * Whether the request couldn't reach the server
 */
function isNetworkError(error: unknown): boolean {
  return isAxiosError(error) && !error.response;
}

type Outcome<T> = { value: T } | { error: unknown };

/**
 * Turns the promise into one that never rejects, calling `onSettled` as soon as it settles
 */
async function settle<T>(promise: Promise<T>, onSettled: () => void): Promise<Outcome<T>> {
  try {
    return { value: await promise };
  } catch (error) {
    return { error };
  } finally {
    onSettled();
  }
}

/**
 * Stores the response in the cache. Used write-behind: the data is shown without waiting for it.
 */
async function persist(...args: Parameters<typeof apiStore.requestAdd>): Promise<void> {
  try {
    await apiStore.requestAdd(...args);
  } catch (error) {
    console.error('[apis] Failed to store the response of', args[0], error);
  }
}

/**
 * Runs the task after the current one (and the rendering it triggers), with background priority where supported
 */
function inBackground(task: () => Promise<void>): void {
  if ('scheduler' in globalThis) {
    void scheduler.postTask(task, { priority: 'background' });
  } else {
    /**
     * Without Prioritized Task Scheduling (Safari)
     * TODO: Remove when integrated in Safari.
     */
    setTimeout(() => void task(), 0);
  }
}

/**
 * The internal logic of the composables: an instance that keeps `data` in sync with the request
 * returned by `getRequest`.
 */
async function useRequest(
  ofBaseItem: boolean,
  getRequest: () => ApiRequest | undefined,
  { globalLoading = true, skipCache: { baseItem: skipBaseItem = false, request: skipRequest = false } = {}, signal: callerSignal }: BaseItemComposableOps = {}
): Promise<ReturnPayload<unknown>> {
  const ready = Promise.withResolvers<ReturnPayload<unknown>>();
  const lifetime = new AbortController();
  const signal = callerSignal ? AbortSignal.any([lifetime.signal, callerSignal]) : lifetime.signal;

  if (signal.aborted) {
    return ready.promise;
  }

  const state = shallowRef<unknown>();
  const loading = shallowRef<boolean | undefined>(false);
  const payload: ReturnPayload<unknown> = { loading, data: computed(() => state.value) };
  /**
   * The promise resolves once there's data. If the cache is skipped, it also resolves after the first attempt.
   */
  const resolveOnAttempt = skipRequest || skipBaseItem;
  const persists = (ofBaseItem && !skipBaseItem) || !skipRequest;
  /**
   * Requests made while offline, by cache key
   */
  const queue = new Map<string, Execution>();
  const hasScope = !!getCurrentScope();
  let scope: EffectScope | undefined;
  let stopPatching: (() => void) | undefined;
  let stopReplay: (() => void) | undefined;
  let latest: Execution | undefined;
  /**
   * The last executed request, to detect changes
   */
  let last: { funcName: string; key: string; args: readonly unknown[] } | undefined;

  const isLatest = (e: Execution) => e === latest && !signal.aborted;
  const show = (e: Execution, value: unknown) => {
    e.shown = true;
    state.value = value;
    loading.value = false;
    ready.resolve(payload);
  };
  const clearQueue = () => {
    queue.clear();
    stopReplay?.();
    stopReplay = undefined;
  };

  /**
   * Reads the cached data of the execution's key and shows it, unless something newer is already shown
   */
  const readCache = async (e: Execution): Promise<boolean> => {
    try {
      const cached = await apiStore.getCachedRequest(e.funcName, e.key);

      /**
       * An array with holes means that some of its items are not stored anymore
       */
      if (isNil(cached) || (isArray(cached) && cached.includes(undefined))) {
        return false;
      }

      if (isLatest(e) && !e.shown) {
        show(e, cached);
      }

      return true;
    } catch (error) {
      console.error('[apis] Failed to read the cache of', e.funcName, error);

      return false;
    }
  };

  /**
   * Retries the queued requests in order, each one under its own key
   */
  const replay = async (): Promise<void> => {
    const queued = queue.values().toArray();

    clearQueue();

    for (const e of queued) {
      if (signal.aborted) {
        return;
      }

      await send(e, true);
    }
  };

  const enqueue = (e: Execution) => {
    if (signal.aborted) {
      return;
    }

    const id = e.funcName + e.key;

    /**
     * Re-inserted, so the queue follows the order of the latest actions
     */
    queue.delete(id);
    queue.set(id, e);
    stopReplay ??= onReconnect(() => void replay());
  };

  const onError = (e: Execution, error: unknown, replaying: boolean, showsLoading: boolean) => {
    /**
     * A cancellation is not an error: it comes from a newer execution
     */
    if (isCancel(error)) {
      return;
    }

    if (replaying && isNetworkError(error)) {
      enqueue(e);
    } else if (showsLoading && isLatest(e)) {
      loading.value = undefined;
    }
  };

  const onData = (e: Execution, value: unknown, showsLoading: boolean) => {
    if (value === undefined) {
      if (showsLoading && isLatest(e)) {
        loading.value = false;
      }

      return;
    }

    if (isLatest(e)) {
      show(e, value);
    }

    /**
     * Superseded responses are still stored under their own key. The write (and its structured clone)
     * runs in a background task, so it doesn't share a frame with the rendering of the data.
     */
    if (persists) {
      inBackground(async () => persist(e.funcName, e.key, ofBaseItem, value, { baseItem: skipBaseItem, request: skipRequest }));
    }
  };

  /**
   * Sends the execution's request and shows its result if it's still the latest one
   */
  const send = async (e: Execution, replaying = false): Promise<void> => {
    if (!isConnectedToServer.value) {
      if (!replaying) {
        useSnackbar(i18next.t('offlineCantDoThisWillRetryWhenOnline'), 'error');
      }

      enqueue(e);

      return;
    }

    const network = { done: false };
    /**
     * Only reads are cancelled on the network: a mutation that was already sent is left to finish
     */
    const outcome = settle(fetchData(e.request, ofBaseItem ? e.signal : undefined), () => {
      network.done = true;
    });
    /**
     * A background refresh of data that is already shown doesn't show any loading state
     */
    const showsLoading = !e.shown && !(await e.cached) && !network.done && isLatest(e);
    const loader = showsLoading && globalLoading ? useLoading() : undefined;

    if (showsLoading) {
      loading.value = true;
      loader?.start();
    }

    const result = await outcome;

    loader?.finish();

    if (signal.aborted) {
      return;
    }

    if ('error' in result) {
      onError(e, result.error, replaying, showsLoading);
    } else {
      onData(e, result.value, showsLoading);
    }
  };

  const run = async (e: Execution) => {
    await send(e);

    if (resolveOnAttempt && !signal.aborted) {
      ready.resolve(payload);
    }
  };

  const execute = (request: ApiRequest, funcName: string, key: string) => {
    latest?.controller.abort();

    /**
     * Only the latest read matters: superseded reads are not retried when the connection is back
     */
    if (ofBaseItem) {
      clearQueue();
    }

    const controller = new AbortController();
    const e: Execution = {
      request,
      funcName,
      key,
      controller,
      signal: AbortSignal.any([signal, controller.signal]),
      shown: false
    };

    latest = e;
    e.cached = skipRequest ? undefined : readCache(e);
    void run(e);
  };

  /**
   * The request and its cache key are computed in the watcher's source, so all the reactive
   * dependencies of the arguments are tracked (JSON.stringify traverses them deeply)
   */
  const evaluate = () => {
    const request = getRequest();

    return request && {
      request,
      funcName: `${request.api.name}.${String(request.method)}`,
      key: JSON.stringify(request.args)
    };
  };

  /**
   * A new execution happens when the endpoint or the key change. The key is compared first because
   * it's an immutable snapshot (it catches arguments mutated in place), and deepEqual catches what JSON can't
   * tell apart (Blob, Date...). A request that becomes undefined does nothing, but it's executed when defined again.
   */
  const onRequest = (next: ReturnType<typeof evaluate>) => {
    if (!next) {
      last = undefined;

      return;
    }

    const { request, funcName, key } = next;

    if (last?.funcName === funcName && last.key === key && deepEqual(last.args, request.args)) {
      return;
    }

    last = { funcName, key, args: request.args };
    execute(request, funcName, key);
  };

  /**
   * Aborting is disposing: no more requests, retries, patches nor writes to data and loading
   */
  signal.addEventListener('abort', () => {
    scope?.stop();
    stopPatching?.();
    clearQueue();
  }, { once: true });

  if (hasScope) {
    onScopeDispose(() => lifetime.abort());
  }

  /**
   * Without an effect scope or a signal nothing would dispose the instance,
   * so it's executed only once (no watchers that could leak)
   */
  if (hasScope || callerSignal) {
    scope = effectScope(true);
    scope.run(() => {
      watch(evaluate, onRequest, { immediate: true });
    });

    if (ofBaseItem) {
      stopPatching = onItemsChanged((updated, deleted) => {
        state.value = patchItems(state.value, updated, deleted);
      });
    }
  } else {
    onRequest(evaluate());
  }

  if (!latest) {
    ready.resolve(payload);
  }

  return ready.promise;
}

/**
 * Builds the request getter of the curried form (`useBaseItem(api, methodName)(...getters)`: the composable
 * takes the endpoint and returns a function that takes the parameter getters)
 */
function curriedRequest(
  api: MaybeRef<ApiFactory<unknown> | undefined>,
  methodName: MaybeRefOrGetter<PropertyKey | undefined>,
  getters: (() => unknown)[]
): () => ApiRequest | undefined {
  return () => {
    const rawApi = unref(api);
    const method = toValue(methodName);

    /**
     * The arguments are not evaluated (nor tracked) until there's something to request
     */
    if (rawApi && !isNil(method)) {
      return { api: rawApi, method, args: getters.map(getter => getter()) };
    }
  };
}

/**
 * Whether the composable was invoked as `(requestGetter, ops?)`. In the curried form `(api, methodName, ops?)`
 * (it returns a function that takes the parameter getters) the second parameter is the method (a string, a ref
 * or a getter) and `api` takes the SDK's Api as parameter.
 */
function isRequestForm(params: unknown[]): params is [() => ApiRequest | undefined, BaseItemComposableOps?] {
  const [first, second] = params;

  return isFunc(first)
    && params.length <= 2
    && (isNil(second) ? first.length === 0 : isObj(second) && !isRef(second));
}

/**
 * Reactively performs item requests to the API:
 *
 * - When the request (its endpoint, method or parameters) changes, it's performed again (once, even if several of them
 * change at once), the previous one is cancelled and the ComputedRef returns updated data
 * - Caches the request response in the apiStore
 * - If there's already cached data in the store for the given parameters, a request to the
 * server it's still performed to refresh (without loading state), but the Promise will be resolved
 * immediately and the ComputedRef will return the cached data first. Otherwise, the previous data stays until the new one arrives.
 * - If the request is made when the connection to the server was lost, the request and their params are queued and executed when the connection is back.
 * Only the latest request is retried.
 *
 * This composable also returns a promise, so it prevents rendering the component with Suspense until the initial request is done
 * (ensuring this way the data is always available before mount).
 * See [Vue docs](https://vuejs.org/guide/built-ins/suspense.html#suspense) for more information.
 *
 * Here's an usage example. **Request parameters must be passed as getters (like props on watchers)**:
 *
 * ```ts
 * const { loading, data: item } = await useBaseItem(getLibraryApi, 'getItem')(() => ({
 *   ...the request parameters
 * }));
 * ```
 *
 * When the endpoint itself depends on reactive state, a getter that returns {@link apiRequest}'s can be passed instead.
 *
 * Caveats:
 * - If not used inside a component's script setup area (or in any Vue's effectScope) and without `ops.signal`, changing parameters will not be reactive.
 * This is done in order to avoid memory leaks.
 * - It only works with requests that return BaseItemDto or BaseItemDtoQueryResult responses. If you need to use another type, you **must**
 * use the `useApi` composable.
 * - **BE CAREFUL**: Since the type of the ComputedRef's of data is always the request's response,
 * if no succesful response data is available at any point, the promise will never resolve to ensure at runtime the expected data is available.
 * This means that the component might never mount if you use it to fetch the initial page data.
 * This forces you to have the correct logic and successful responses in normal conditions.
 * If the user has lost the internet connection, for example, it won't be redirected to the new page's component,
 * since it will never mount, and that's what we want! (so the user can only navigate data he has already acquired).
 * This will not happen if either ``api`` or ``methodName`` are set undefined (or the request getter returns undefined), so
 * you can use that composable invokation after mount (like in LikeButton component).
 * - Aborting `ops.signal` disposes the instance like unmounting its component does: the request in progress is cancelled,
 * the queued ones are discarded and the data isn't updated anymore (a pending promise stays pending).
 *
 * Don't worry, TypeScript will tell you that `data` is always `never` when you can't use the composable with an specific API method.
 *
 * @param api - The API's endpoint to use.
 * @param methodname- - The operation to execute.
 * @param ops.globalLoading - Show the global loading indicator or not for this request. Defaults to true.
 * This parameter is ignored if the request is already cached and it's being refreshed (no loading indicator is shown in that case).
 * @param ops.skipCache.request - USE WITH CAUTION, SINCE IT'S BETTER TO CACHE EVERYTHING BY DEFAULT.
 * Whether to skip the cache or not. Useful for requests whose return value are known to be useless to cache,
 * like marking an item as played or favorite. The promise resolves after the first attempt, even if it failed. Defaults to false.
 * @param ops.skipCache.baseItem - USE WITH CAUTION, SINCE IT'S BETTER TO CACHE EVERYTHING BY DEFAULT.
 * Same as above, but also for baseItems. Defaults to false.
 * @param ops.signal - Disposes the instance when aborted. With it, the instance is reactive even outside an effect scope.
 * @returns data  - The BaseItemDto or BaseItemDto[] that was requested.
 * @returns loading - A boolean ref that indicates if the request is in progress. Undefined if there was an error
 */
export function useBaseItem<Q extends ApiRequest>(
  request: () => Q | undefined,
  ops?: BaseItemComposableOps
): Promise<ReturnPayload<BaseItemData<RequestData<Q>>>>;
export function useBaseItem<T extends Record<K, AnyFunc>, K extends keyof T>(
  api: MaybeRef<ApiFactory<T> | undefined>,
  methodName: MaybeRefOrGetter<K | undefined>,
  ops?: BaseItemComposableOps
): <U extends ParametersAsGetters<T[K]>>(...args: U & ExactGetters<T[K], U>) => Promise<ReturnPayload<BaseItemData<ResponseData<T[K]>>>>;
export function useBaseItem(...params: unknown[]): unknown {
  if (isRequestForm(params)) {
    return useRequest(true, params[0], params[1]);
  }

  const [api, methodName, ops] = params as [ApiFactory<unknown> | undefined, MaybeRefOrGetter<PropertyKey | undefined>, BaseItemComposableOps?];

  return async (...getters: (() => unknown)[]) => useRequest(true, curriedRequest(api, methodName, getters), ops);
}

/**
 * Reactively performs requests to the API:
 *
 * - When the request (its endpoint, method or parameters) changes, it's performed again (once, even if several of them
 * change at once) and the ComputedRef returns updated data. Requests already sent are not cancelled (they might be mutations),
 * but only the response of the latest one is shown.
 * - Caches the request response in the apiStore
 * - If there's already cached data in the store for the given parameters, a request to the
 * server it's still performed to refresh (without loading state), but the Promise will be resolved
 * immediately and the ComputedRef will return the cached data first. Otherwise, the previous data stays until the new one arrives.
 * - If the request is made when the connection to the server was lost, the request and their params are queued and executed when the connection is back.
 * Every queued request is retried in order, once per different parameters.
 *
 * This composable also returns a promise, so it prevents rendering the component with Suspense until the initial request is done
 * (ensuring this way the data is always available before mount).
 * See [Vue docs](https://vuejs.org/guide/built-ins/suspense.html#suspense) for more information.
 *
 * Here's an usage example. **Request parameters must be passed as getters (like props on watchers)**.:
 *
 * ```ts
 * const { loading, data: item } = await useApi(getItemUpdateApi, 'updateItemContentType')(() => ({
 *   ...the request parameters
 * }));
 * ```
 *
 * When the endpoint itself depends on reactive state, a getter that returns {@link apiRequest}'s can be passed instead.
 *
 * Caveats:
 * - If not used inside a component's script setup area (or in any Vue's effectScope) and without `ops.signal`, changing parameters will not be reactive.
 * This is done in order to avoid memory leaks.
 * - It only works with requests that doesn't return BaseItemDto or BaseItemDtoQueryResult responses. If the return result
 * of your request is any of those types, you **must** use the `useBaseItem` composable.
 * - **BE CAREFUL**: Since the type of the ComputedRef's of data is always the request's response,
 * if no succesful response data is available at any point (**and skipCache = false**),
 * the promise will never resolve to ensure at runtime the expected data is available.
 * This means that the component might never mount if you use it to fetch the initial page data.
 * This forces you to have the correct logic and successful responses in normal conditions.
 * If the user has lost the internet connection, for example, it won't be redirected to the new page's component,
 * since it will never mount, and that's what we want! (so the user can only navigate data he has already acquired).
 * This will not happen if either ``api`` or ``methodName`` are set undefined (or the request getter returns undefined), so
 * you can use that composable invokation after mount (like in LikeButton component).
 * - Aborting `ops.signal` disposes the instance like unmounting its component does: the queued requests are discarded
 * and the data isn't updated anymore (a request already sent still reaches the server; a pending promise stays pending).
 *
 * Don't worry, TypeScript will tell you that `data` is always `never` when you can't use the composable with an specific API method.
 *
 * @param api - The API's endpoint to use.
 * @param methodname- - The operation to execute.
 * @param ops - Composable options
 * @param ops.skipCache.request - USE WITH CAUTION, SINCE IT'S BETTER TO CACHE EVERYTHING BY DEFAULT.
 * Whether to skip the cache or not. Useful for requests whose return value are known to be useless to cache,
 * like marking an item as played or favorite. The promise resolves after the first attempt, even if it failed. Defaults to false.
 * @param ops.globalLoading - Show the global loading indicator or not for this request. Defaults to true.
 * This parameter is ignored if the request is already cached and it's being refreshed (no loading indicator is shown in that case).
 * @param ops.signal - Disposes the instance when aborted. With it, the instance is reactive even outside an effect scope.
 * @returns data  - The request data.
 * @returns loading - A boolean ref that indicates if the request is in progress. Undefined if there was an error
 */
export function useApi<Q extends ApiRequest>(
  request: () => Q | undefined,
  ops?: ComposableOps
): Promise<ReturnPayload<ApiData<RequestData<Q>>>>;
export function useApi<T extends Record<K, AnyFunc>, K extends keyof T>(
  api: MaybeRef<ApiFactory<T> | undefined>,
  methodName: MaybeRefOrGetter<K | undefined>,
  ops?: ComposableOps
): <U extends ParametersAsGetters<T[K]>>(...args: U & ExactGetters<T[K], U>) => Promise<ReturnPayload<ApiData<ResponseData<T[K]>>>>;
export function useApi(...params: unknown[]): unknown {
  if (isRequestForm(params)) {
    return useRequest(false, params[0], params[1]);
  }

  const [api, methodName, ops] = params as [ApiFactory<unknown> | undefined, MaybeRefOrGetter<PropertyKey | undefined>, ComposableOps?];

  return async (...getters: (() => unknown)[]) => useRequest(false, curriedRequest(api, methodName, getters), ops);
}
