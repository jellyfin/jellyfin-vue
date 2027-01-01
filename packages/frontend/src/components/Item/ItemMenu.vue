<template>
  <JMenu
    v-if="options.length"
    ref="menu"
    v-model="show"
    :point
    position="top">
    <VBtn
      :variant="outlined ? 'outlined' : undefined"
      icon
      size="small"
      @click.stop="onActivatorClick"
      @contextmenu.stop.prevent="onRightClick">
      <JIcon class="i-mdi:dots-vertical" />
    </VBtn>
    <template #content>
      <VList
        nav
        v-bind="{ autofocus: true }">
        <template v-for="(section, index1) in options">
          <VDivider
            v-if="section.length && index1 > 0"
            :key="`item-${item.Id}-section-${index1}-divider`" />
          <VListItem
            v-for="(menuOption, index2) in section"
            :key="`item-${item.Id}-section-${index1}-option-${index2}`"
            class="text"
            :disabled="menuOption.disabled"
            :title="menuOption.title"
            @click="menuOption.action">
            <template #prepend>
              <JIcon
                :class="menuOption.icon"
                class="uno-w-10" />
            </template>
          </VListItem>
        </template>
      </VList>
    </template>
  </JMenu>
  <MetadataEditorDialog
    v-if="metadataDialog && itemId"
    :item-id="itemId"
    @close="metadataDialog = false" />
  <RefreshMetadataDialog
    v-if="refreshDialog && item.Id"
    :item="item"
    @close="refreshDialog = false" />
  <IdentifyDialog
    v-if="identifyItemDialog && item.Id"
    :item="item"
    @close="identifyItemDialog = false" />
  <MediaDetailDialog
    v-if="mediaInfoDialog && item.Id"
    :item="item"
    :media-source-index="mediaSourceIndex"
    @close="mediaInfoDialog = false" />
</template>

<script lang="ts">
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { useClipboard, useEventListener } from '@vueuse/core';
import { computed, getCurrentInstance, onMounted, shallowRef, useTemplateRef, watch } from 'vue';
import { useTranslation } from 'i18next-vue';
import { useRoute, useRouter } from 'vue-router';
import { isNil, isStr } from '@jellyfin-vue/shared/validation';
import {
  canIdentify,
  canInstantMix,
  canRefreshMetadata,
  canResume,
  getItemDownloadUrl,
  getItemIdFromSourceIndex,
  getItemSeasonDownloadMap,
  getItemSeriesDownloadMap
} from '#/utils/items.ts';
import { taskManager } from '#/store/task-manager.ts';
import { playbackManager } from '#/store/playback-manager.ts';
import { apiStore } from '#/store/dbs/api/index.ts';
import { remote } from '#/plugins/remote/index.ts';
import { useSnackbar } from '#/composables/use-snackbar.ts';
import { useConfirmDialog } from '#/composables/use-confirm-dialog.ts';

interface MenuOption {
  title: string;
  icon: string;
  action: () => void;
  disabled?: boolean;
}
</script>

<script setup lang="ts">
const { item, outlined, queue, mediaSourceIndex } = defineProps<{
  item: BaseItemDto;
  outlined?: boolean;
  queue?: boolean;
  mediaSourceIndex?: number;
}>();

const emit = defineEmits<{
  active: [];
  inactive: [];
}>();

const { t } = useTranslation();
const router = useRouter();
const route = useRoute();

const parent = getCurrentInstance()?.parent;
const menu = useTemplateRef('menu');

/**
 * An entry that opens a dialog closes the whole chain of open menus first (like the queue the item menu is open in)
 */
function closeMenus(): void {
  menu.value?.closeChain();
}
const show = shallowRef(false);

const itemId = computed(
  () => getItemIdFromSourceIndex(
    item, mediaSourceIndex
  )
);
const point = shallowRef<{ x: number; y: number; width: number; height: number; buttons: number }>();
const metadataDialog = shallowRef(false);
const refreshDialog = shallowRef(false);
const identifyItemDialog = shallowRef(false);
const mediaInfoDialog = shallowRef(false);

const isActive = computed(() => show.value || metadataDialog.value || refreshDialog.value || identifyItemDialog.value || mediaInfoDialog.value);

watch(isActive, newVal =>
  emit(newVal ? 'active' : 'inactive')
);

const errorMessage = t('anErrorHappened');
const isItemRefreshing = computed(
  () => !isNil(taskManager.getTask(item.Id ?? ''))
);
const itemDeletionName = computed(() => {
  const parentName = item.Name ?? undefined;
  const mediaSource = item.MediaSources?.[mediaSourceIndex ?? -1];

  if (mediaSource?.Name) {
    let name = mediaSource.Name;

    if (parentName) {
      name = `${parentName} - ${name}`;
    }

    return name;
  }

  return parentName;
});

/**
 * == ACTIONS ==
 */
/**
 * Playback related actions
 */
const playNextAction = {
  title: t('playNext'),
  icon: 'i-mdi:play-speed',
  action: async (): Promise<void> => {
    await playbackManager.playNext(item);
    useSnackbar(t('itemPlayNext'), 'success');
  }
};
const pushToTopOfQueueAction = {
  title: t('pushToTop'),
  icon: 'i-mdi:arrow-expand-up',
  action: (): void => {
    playbackManager.changeItemPosition(item.Id, 0);
  }
};
const removeFromQueueAction = {
  title: t('removeFromQueue'),
  icon: 'i-mdi:playlist-minus',
  action: (): void => {
    playbackManager.removeFromQueue(item.Id ?? '');
  }
};
const pushToBottomOfQueueAction = {
  title: t('pushToBottom'),
  icon: 'i-mdi:arrow-expand-down',
  action: (): void => {
    playbackManager.changeItemPosition(
      item.Id,
      playbackManager.queueLength.value - 1
    );
  }
};
const playFromBeginningAction = {
  title: t('playFromBeginning'),
  icon: 'i-mdi:replay',
  action: async (): Promise<void> => {
    await playbackManager.play({
      item: item
    });
  }
};
const shuffleAction = {
  title: t('shuffle'),
  icon: 'i-mdi:shuffle',
  action: async (): Promise<void> => {
    await playbackManager.play({
      item: item,
      initiator: item,
      startShuffled: true
    });
  }
};
const addToQueueAction = {
  title: t('addToQueue'),
  icon: 'i-mdi:playlist-plus',
  action: async (): Promise<void> => {
    await playbackManager.addToQueue(item);
    useSnackbar(t('addedToQueue'), 'success');
  }
};
const instantMixAction = {
  title: t('instantMix'),
  icon: 'i-mdi:disc',
  action: async (): Promise<void> => {
    if (item.Id) {
      try {
        await playbackManager.instantMixFromItem(item.Id);
        useSnackbar(t('instantMixQueued'), 'success');
      } catch {
        useSnackbar(errorMessage, 'error');
      }
    }
  }
};
/**
 * Item related actions
 */
const mediaInfoAction = {
  title: t('mediaInfo'),
  icon: 'i-mdi:information',
  action: (): void => {
    closeMenus();
    mediaInfoDialog.value = true;
  }
};
const refreshAction = {
  title: t('refreshMetadata'),
  icon: 'i-mdi:refresh',
  action: (): void => {
    closeMenus();
    refreshDialog.value = true;
  },
  disabled: isItemRefreshing.value
};
const editMetadataAction = {
  title: t('editMetadata'),
  icon: 'i-mdi:pencil-outline',
  action: (): void => {
    closeMenus();
    metadataDialog.value = true;
  }
};
const deleteItemAction = {
  title: t('deleteItem'),
  icon: 'i-mdi:delete',
  action: async (): Promise<void> => {
    closeMenus();
    await useConfirmDialog(
      async () => {
        if (!itemId.value) {
          return;
        }

        try {
          await apiStore.itemDelete(itemId.value);

          if (itemId.value === item.Id && route.fullPath.includes(itemId.value)) {
            await router.replace('/');
          }
        } catch (error) {
          console.error(error);

          useSnackbar(errorMessage, 'error');
        }
      },
      {
        title: t('deleteItem'),
        text: t('deleteItemDescription'),
        subtitle: itemDeletionName.value,
        confirmText: t('delete')
      }
    );
  }
};
const identifyItemAction = {
  title: t('identify'),
  icon: 'i-mdi:cloud-search',
  action: (): void => {
    closeMenus();
    identifyItemDialog.value = true;
  }
};
const copyDownloadURLAction = {
  title: t('copyStreamURL'),
  icon: 'i-mdi:content-copy',
  action: async (): Promise<void> => {
    const clipboard = useClipboard();

    if (!clipboard.isSupported.value) {
      useSnackbar(t('clipboardUnsupported'), 'error');

      return;
    }

    let streamUrls: Map<string, string> | string | undefined;

    if (item.Id) {
      switch (item.Type) {
        case 'Season': {
          streamUrls = await getItemSeasonDownloadMap(item.Id);
          break;
        }
        case 'Series': {
          streamUrls = await getItemSeriesDownloadMap(item.Id);
          break;
        }
        default: {
          streamUrls = getItemDownloadUrl(itemId.value);
          break;
        }
      }

      /**
       * The Map is mapped to an string like: EpisodeName: DownloadUrl
       */
      const text
        = streamUrls instanceof Map
          ? [...streamUrls]
              .map(([k, v]) => `(${k}) - ${v}`)
              .join('\n')
          : streamUrls;

      const copyAction = async (txt: string): Promise<void> => {
        await clipboard.copy(txt);
        useSnackbar(t('clipboardSuccess'), 'success');
      };

      if (text && !isStr(streamUrls)) {
        closeMenus();
      }

      if (text) {
        await (isStr(streamUrls)
          ? copyAction(text)
          : useConfirmDialog(async () => await copyAction(text),
              {
                title: t('copyPrompt'),
                text: text,
                confirmText: t('accept')
              }
            )
        );
      } else {
        useSnackbar(errorMessage, 'error');
      }
    }
  }
};
/**
 * == END OF ACTIONS ==
 */

/**
 * Options to show when the item menu is invoked in a queue item
 */
function getQueueOptions(): MenuOption[] {
  const queueOptions: MenuOption[] = [];

  if (
    queue
    && playbackManager.queueHasItem(item.Id ?? '')
  ) {
    queueOptions.push(pushToTopOfQueueAction);

    if (playbackManager.currentItem.value?.Id !== item.Id) {
      queueOptions.push(removeFromQueueAction);
    }

    if (
      playbackManager.nextItem.value?.Id !== item.Id
      && playbackManager.currentItem.value?.Id !== item.Id
    ) {
      queueOptions.push(playNextAction);
    }

    queueOptions.push(pushToBottomOfQueueAction);
  }

  return queueOptions;
}

/**
 * Playback options for the items
 */
function getPlaybackOptions(): MenuOption[] {
  const playbackOptions: MenuOption[] = [];

  if (canResume(item)) {
    playbackOptions.push(playFromBeginningAction);
  }

  playbackOptions.push(shuffleAction);

  if (playbackManager.currentItem.value) {
    if (
      playbackManager.nextItem.value?.Id !== item.Id
      && playbackManager.currentItem.value.Id !== item.Id
      && !queue
    ) {
      playbackOptions.push(playNextAction);
    }

    playbackOptions.push(addToQueueAction);
  }

  if (canInstantMix(item) && playbackManager.currentItem.value) {
    playbackOptions.push(instantMixAction);
  }

  return playbackOptions;
}

/**
 * Copy and download action for the current selected item
 */
function getCopyOptions(): MenuOption[] {
  const copyActions: MenuOption[] = [];

  if (remote.auth.currentUser.value?.Policy?.EnableContentDownloading) {
    copyActions.push(copyDownloadURLAction);
  }

  return copyActions;
}

/**
 * Library options for libraries
 */
function getLibraryOptions(): MenuOption[] {
  const libraryOptions: MenuOption[] = [];

  if (item.MediaSources) {
    libraryOptions.push(mediaInfoAction);
  }

  if (canRefreshMetadata(item)) {
    libraryOptions.push(refreshAction);
  }

  if (remote.auth.currentUser.value?.Policy?.IsAdministrator) {
    libraryOptions.push(editMetadataAction);

    if (canIdentify(item)) {
      libraryOptions.push(identifyItemAction);
    }
  }

  if (
    remote.auth.currentUser.value?.Policy?.EnableContentDeletion
    || remote.auth.currentUser.value?.Policy?.EnableContentDeletionFromFolders
  ) {
    libraryOptions.push(deleteItemAction);
  }

  return libraryOptions;
}

const options = computed(() => {
  return [
    getQueueOptions(),
    getPlaybackOptions(),
    getCopyOptions(),
    getLibraryOptions()
  ];
});

/**
 * The browser's default size of a pointer's contact: the fallback for a contextmenu event that's a plain MouseEvent
 * (like the one a keyboard opens it with), which has none
 */
const defaultContact = new PointerEvent('');

/**
 * Right click handler for button or parent element. A right click while the menu is open only closes it: moving the
 * point first would move the closing menu.
 */
function onRightClick(e: MouseEvent | PointerEvent): void {
  e.stopPropagation();
  e.preventDefault();

  if (show.value) {
    show.value = false;

    return;
  }

  point.value = {
    x: e.clientX,
    y: e.clientY,
    width: ('width' in e && e.width) || defaultContact.width,
    height: ('height' in e && e.height) || defaultContact.height,
    buttons: e.buttons
  };
  show.value = true;
}

/**
 * Handle left click using the item menu button
 */
function onActivatorClick(): void {
  point.value = undefined;
}

onMounted(() => {
  const parentHtml = parent?.subTree.el;

  if (parentHtml instanceof HTMLElement) {
    useEventListener(parentHtml, 'contextmenu', onRightClick);
  }
});
</script>

<style scoped>
.text {
  font-size: unset !important;
  line-height: unset !important;
}
</style>
