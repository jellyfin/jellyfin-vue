<template>
  <JDraggableList
    :items="playbackManager.queue.value"
    :item-key="getKey"
    @reorder="onReorder">
    <template #default="{ item, index }">
      <JHover v-slot="{ isHovering }">
        <VListItem
          :ref="(el) => setRow(getKey(item), el)"
          :title="item.Name ?? ''"
          :subtitle="getArtists(item)"
          class="uno-cursor-grab"
          :class="{ 'text-primary font-weight-bold': isPlaying(index) }"
          @click="playbackManager.currentItemIndex.value = index">
          <template #prepend>
            <VListItemAction
              :key="index"
              class="uno-min-w-10"
              start>
              <template v-if="!isHovering">
                {{ index + 1 }}
              </template>
              <JIcon
                v-else
                class="i-mdi:drag-horizontal" />
            </VListItemAction>
            <VAvatar>
              <BlurhashImage :item="item" />
            </VAvatar>
          </template>
          <template #append>
            <LikeButton
              v-hide="isPlaying(index)"
              :item="item" />
            <!--
              ItemMenu has several root nodes, so Vue would ignore a directive on it: the directive goes on a wrapper that
              doesn't take part in the layout.
            -->
            <span
              v-hide="isPlaying(index)"
              class="uno-contents">
              <ItemMenu
                :item="item"
                :context-target="rows.get(getKey(item))"
                queue />
            </span>
          </template>
        </VListItem>
      </JHover>
    </template>
  </JDraggableList>
</template>

<script setup lang="ts">
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client';
import { shallowReactive, type ComponentPublicInstance } from 'vue';
import { playbackManager } from '#/store/playback-manager.ts';

/**
 * The rows of the queue, whose right clicks open the item's menu
 */
const rows = shallowReactive(new Map<string, Element>());

/**
 * The key of an item in the list
 */
function getKey(item: BaseItemDto): string {
  return item.Id ?? item.Name ?? '';
}

/**
 * Keeps the row of an item in `rows` while it's rendered
 */
function setRow(key: string, row: Element | ComponentPublicInstance | null): void {
  const element = row instanceof Element ? row : row?.$el;

  if (element instanceof Element) {
    rows.set(key, element);
  } else {
    rows.delete(key);
  }
}

/**
 * Reorder the queue
 */
function onReorder(event: { item: BaseItemDto; newIndex: number }): void {
  if (event.item.Id) {
    playbackManager.changeItemPosition(event.item.Id, event.newIndex);
  }
}

/**
 * Checks if the item in the current position is playing
 */
function isPlaying(index: number): boolean {
  return index === playbackManager.currentItemIndex.value;
}

/**
 * Gets the artists of the item
 */
function getArtists(item: BaseItemDto): string | undefined {
  return item.Artists ? item.Artists.join(', ') : undefined;
}

</script>
