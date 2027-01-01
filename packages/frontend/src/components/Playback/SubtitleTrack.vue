<template>
  <!--
    The cue's box covers the element it's in, which hugs the picture: the cue is sized and placed against that box (a
    size container), so it stays on the picture whatever the size of the player
  -->
  <div
    class="uno-text-center uno-flex uno-flex-col uno-pointer-events-none uno-[container-type:size] uno-items-center uno-inset-0 uno-justify-end uno-absolute">
    <span
      class="uno-color-subtitle"
      :class="{ 'stroked': subtitleSettings.state.value.stroke }"
      :style="subtitleStyle">
      <template v-if="preview">
        {{ $t('subtitlePreviewText') }}
      </template>
      <JSafeHtml
        v-else-if="!isNil(currentSubtitle?.sub)"
        :html="currentSubtitle.sub.text" />
    </span>
  </div>
</template>

<script setup lang="ts">
import { computed, type StyleValue } from 'vue';
import { isNil } from '@jellyfin-vue/shared/validation';
import { subtitleSettings } from '#/store/settings/subtitle.ts';
import { DEFAULT_TYPOGRAPHY } from '#/store/settings/theme.ts';
import { playerElement } from '#/store/player-element.ts';
import type { ParsedSubtitleTrack, Dialogue } from '#/plugins/workers/generic/subtitles.ts';
import { playbackManager } from '#/store/playback-manager.ts';

const { preview } = defineProps<{
  /**
   * Whether the subtitle track is in preview mode.
   */
  preview?: boolean;
}>();

/**
 * Update the current subtitle based on the current time of the media element.
 *
 * Loops in the first run (we can't assume that the first run will appear at index 0,
 * since the user can seek to any position) when 'previous' is undefined and then relies in previous
 * to find the next one
 */
const predicate = (d?: Dialogue) => d && d.start <= playbackManager.currentTime.value && d.end >= playbackManager.currentTime.value;
const findSubtitle = (dialogue: ParsedSubtitleTrack['dialogue'], start = 0) => {
  const index = dialogue.slice(start).findIndex(d => predicate(d));

  return index === -1 ? undefined : index + start;
};

const dialogue = computed(() => playerElement.currentExternalSubtitleTrack.value?.parsed?.dialogue);
const currentSubtitle = computed<undefined | { index: number; sub?: Dialogue }>((previous) => {
  if (isNil(dialogue.value)) {
    return;
  }

  const hasPrevious = !isNil(previous);
  const nextIndex = hasPrevious ? previous.index + 1 : 0;
  const isNext = hasPrevious && predicate(dialogue.value[nextIndex]);
  const isCurrent = hasPrevious && predicate(dialogue.value[previous.index]);

  if (isCurrent) {
    return previous;
  } else {
    const newIndex = isNext ? nextIndex : findSubtitle(dialogue.value, nextIndex);

    if (!isNil(newIndex)) {
      return { index: newIndex, sub: dialogue.value[newIndex] };
    }

    if (hasPrevious) {
      return { index: previous.index };
    }
  }
});

const fontFamily = computed(() => {
  if (subtitleSettings.state.value.fontFamily === 'default') {
    return DEFAULT_TYPOGRAPHY;
  }

  if (subtitleSettings.state.value.fontFamily === 'system') {
    return 'system-ui';
  }

  if (subtitleSettings.state.value.fontFamily !== 'auto') {
    return subtitleSettings.state.value.fontFamily;
  }
});

/**
 * Computed style for subtitle text element
 * reactive to client subtitle appearance settings.
 *
 * Against the picture (the cue's box): the size is WebVTT's (5% of the height of the video's rendering area, WebVTT
 * 7.4 "Applying CSS properties to WebVTT Node Objects") times the setting, never bigger than the setting in em (the size
 * of the app's text, as on large screens), and the distance to the bottom is a percentage of the picture's height.
 */
const subtitleStyle = computed<StyleValue>(() => {
  return {
    fontSize: `calc(${subtitleSettings.state.value.fontSize} * min(1em, 5cqh))`,
    marginBottom: `${subtitleSettings.state.value.positionFromBottom}cqh`,
    backgroundColor: subtitleSettings.state.value.backdrop ? 'rgba(0, 0, 0, 0.5)' : 'transparent',
    /**
     * Unwrap font family and stroke style if stroke is enabled
     */
    ...(fontFamily.value && {
      fontFamily: `${fontFamily.value} !important`
    })
  };
});
</script>

<style scoped>
.stroked {
  -webkit-text-stroke: 7px black;
  text-shadow: 2px 2px 15px black;
  paint-order: stroke fill;
}
</style>
