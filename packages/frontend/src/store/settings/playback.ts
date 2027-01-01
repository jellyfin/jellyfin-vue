import { computed } from 'vue';
import { isBool, isNumber, isObj, isUndef, sealed } from '@jellyfin-vue/shared/validation';
import { SyncedStore } from '#/store/super/synced-store.ts';

/**
 * Where the user left the mini video player: its distance in px to the closest vertical (`x`) and horizontal (`y`)
 * edges of the viewport, which ones they are (`right`, `bottom`), and its width in px (undefined: the default).
 * Relative to the closest corner, the player keeps its place when the viewport changes size.
 */
export interface MiniVideoPlayerPosition {
  x: number;
  y: number;
  right: boolean;
  bottom: boolean;
  width?: number;
}

export interface PlaybackSettingsState {
  'miniVideoPlayer.position'?: MiniVideoPlayerPosition;
}

/** Whether a value is a position of the mini video player */
function isMiniVideoPlayerPosition(value: unknown): value is MiniVideoPlayerPosition {
  if (!isObj(value)) {
    return false;
  }

  const { x, y, right, bottom, width } = value as Partial<Record<keyof MiniVideoPlayerPosition, unknown>>;

  return isNumber(x) && isNumber(y) && isBool(right) && isBool(bottom) && (isUndef(width) || isNumber(width));
}

/**
 * Playback preferences. Each setting is exposed as a validated, writable computed: the local storage isn't
 * validated when loaded, so a value that is not valid reads as the default instead of reaching the player.
 */
@sealed
class PlaybackSettingsStore extends SyncedStore<PlaybackSettingsState> {
  /**
   * See {@link PlaybackSettingsState['miniVideoPlayer.position']}. Setting it to undefined forgets it: the player
   * goes back to its default place and width.
   */
  public readonly miniVideoPlayerPosition = computed({
    get: (): MiniVideoPlayerPosition | undefined => {
      const value: unknown = this._state.value['miniVideoPlayer.position'];

      return isMiniVideoPlayerPosition(value) ? value : undefined;
    },
    set: (value?: MiniVideoPlayerPosition) => {
      this._state.value['miniVideoPlayer.position'] = value;
    }
  });

  public constructor() {
    super({
      storeKey: 'playbackSettings',
      defaultState: () => ({
        'miniVideoPlayer.position': undefined
      }),
      persistenceType: 'localStorage',
      resetOnLogout: true
    },
    /**
     * Nothing is synced with the server: the mini player's position depends on the device
     */
    new Set<keyof PlaybackSettingsState>());
  }
}

export const playbackSettings = new PlaybackSettingsStore();
