<template>
  <JTooltip
    :text="$t('subtitles')"
    position="top">
    <JMenu
      v-model="menuModel"
      :close-on-content-click="false"
      position="top"
      transition="slide-y">
      <VBtn
        icon
        class="uno-self-center"
        :disabled="
          !playerElement.currentItemParsedSubtitleTracks.value ||
            playerElement.currentItemParsedSubtitleTracks.value.length === 0
        ">
        <JIcon
          :class="{
            'i-mdi:closed-caption': playbackManager.currentSubtitleTrack.value,
            'i-mdi:closed-caption-outline': !playbackManager.currentSubtitleTrack.value
          }" />
      </VBtn>
      <template #content>
        <VList
          class="uno-overflow-hidden"
          v-bind="{ autofocus: true }">
          <VListItem
            v-for="track of tracks"
            :key="track.srcIndex"
            :title="track.label"
            @click="
              playbackManager.currentSubtitleTrack.value = track.srcIndex
            ">
            <template
              v-if="track.srcIndex === playbackManager.currentSubtitleTrack.value?.Index"
              #prepend>
              <JIcon class="i-mdi:check uno-w-10" />
            </template>
          </VListItem>
        </VList>
      </template>
    </JMenu>
  </JTooltip>
</template>

<script setup lang="ts">
import { SubtitleDeliveryMethod } from '@jellyfin/sdk/lib/generated-client';
import { computed } from 'vue';
import { useTranslation } from 'i18next-vue';
import { playbackManager } from '#/store/playback-manager.ts';
import { playerElement } from '#/store/player-element.ts';

const menuModel = defineModel<boolean>();

const { t } = useTranslation();

const tracks = computed(() => {
  const subs = playerElement.currentItemParsedSubtitleTracks.value;

  return [
    {
      label: t('disabled'),
      srcIndex: -1,
      type: SubtitleDeliveryMethod.External
    },
    ...(subs ?? [])
  ];
});
</script>
