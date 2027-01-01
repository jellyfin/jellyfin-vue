<template>
  <JTooltip
    position="top"
    :text="$t('queue')">
    <JMenu
      v-model="menuModel"
      :close-on-content-click="closeOnClick"
      position="top"
      transition="slide-y">
      <VBtn
        icon
        class="uno-self-center">
        <JIcon class="i-mdi:playlist-play" />
      </VBtn>
      <template #content>
        <VCard :width="listWidth">
          <VList>
            <VListItem :title="sourceText">
              <template #prepend>
                <VAvatar>
                  <BlurhashImage
                    v-if="playbackManager.initiator.value"
                    :item="playbackManager.initiator.value" />
                  <JIcon
                    v-else
                    :class="modeIcon" />
                </VAvatar>
              </template>
              <template #subtitle>
                {{ getTotalEndsAtTime(playbackManager.queue.value) }} -
                {{
                  $t('queueItems', {
                    items: playbackManager.queueLength.value
                  })
                }}
              </template>
            </VListItem>
          </VList>
          <VDivider />
          <!--
            The autofocus is on the queue's list: the list above has nothing that takes the focus.
          -->
          <VList
            :style="{ minHeight: listHeight, maxHeight: listHeight }"
            v-bind="{ autofocus: true }">
            <DraggableQueue />
          </VList>
          <VSpacer />
          <VCardActions>
            <JTooltip
              position="top"
              :text="$t('clearQueue')">
              <VBtn
                icon
                @click="playbackManager.stop">
                <JIcon class="i-mdi:playlist-remove" />
              </VBtn>
            </JTooltip>
            <JTooltip
              position="top"
              :text="$t('saveAsPlaylist')">
              <VBtn
                icon
                disabled>
                <JIcon class="i-mdi:content-save" />
              </VBtn>
            </JTooltip>
            <VSpacer />
          </VCardActions>
        </VCard>
      </template>
    </JMenu>
  </JTooltip>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useTranslation } from 'i18next-vue';
import { JTooltip } from '@jellyfin-vue/ui-toolkit/components';
import { getTotalEndsAtTime } from '#/utils/time.ts';
import { InitMode, playbackManager } from '#/store/playback-manager.ts';

const { size = 40, closeOnClick } = defineProps<{
  size?: number;
  closeOnClick?: boolean;
}>();

const { t } = useTranslation();

const menuModel = ref(false);
const listWidth = computed(() => `${size}vw`);
const listHeight = computed(() => `${size}vh`);

const sourceText = computed(() => {
  /**
   * TODO: Properly refactor this once search and other missing features are implemented, as discussed in
   * https://github.com/jellyfin/jellyfin-vue/pull/609
   */
  const unknownSource = t('unknown');
  const isFromAlbum = playbackManager.currentItem.value?.AlbumId
    === playbackManager.initiator.value?.Id;
  const substitution = {
    item: playbackManager.initiator.value?.Name
  };

  switch (playbackManager.playbackInitMode.value) {
    case InitMode.Unknown: {
      return unknownSource;
    }
    case InitMode.Item: {
      return isFromAlbum
        ? t('playingFrom', substitution)
        : unknownSource;
    }
    case InitMode.Shuffle: {
      return t('playinginShuffle');
    }
    case InitMode.ShuffleItem: {
      return isFromAlbum
        ? t('playingItemInShuffle', substitution)
        : unknownSource;
    }
  }
});

const modeIcon = computed(() =>
  playbackManager.playbackInitMode.value === InitMode.Shuffle
    ? 'i-mdi:shuffle'
    : 'i-mdi:playlist-music'
);
</script>
