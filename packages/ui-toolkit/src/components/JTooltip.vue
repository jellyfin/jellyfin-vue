<template>
  <JAnchor
    v-if="$slots.content || text"
    ref="anchor"
    :position
    :open="isOpen"
    :offset="10"
    class="uno-bg-tooltip/80 uno-pointer-events-none uno-rounded-sm uno-text-sm uno-px-2 uno-py-1 uno-[position-visibility:anchors-valid]"
    role="tooltip">
    <template #content>
      <slot name="content">
        {{ text }}
      </slot>
    </template>
    <JHover ref="hoverRef">
      <JSlot
        @pointerenter.passive="onPointerenter"
        @pointerdown.passive="pressed = true">
        <slot />
      </JSlot>
    </JHover>
  </JAnchor>
  <slot v-else />
</template>

<script setup lang="ts">
import { useEventListener } from '@vueuse/core';
import { computed, shallowRef, useTemplateRef, watch } from 'vue';
import JAnchor from './JAnchor/JAnchor.vue';
import JHover from './JHover.vue';
import JSlot from './JSlot.vue';
import type { JAnchorProps } from '#/types.d.ts';

const { position = 'bottom', text } = defineProps<Pick<JAnchorProps, 'position'> & { text?: string }>();
const hoverComp = useTemplateRef('hoverRef');
const anchorComp = useTemplateRef('anchor');
/**
 * Tooltips are rendered in the top layer, above any other overlay. Once the activator is pressed,
 * the tooltip is hidden until the pointer leaves it, so it doesn't cover what the activator opens (like menus)
 */
const pressed = shallowRef(false);
const isOpen = computed(() => Boolean(hoverComp.value?.isHovering) && !pressed.value);
const activator = shallowRef<Element>();

/** Remembers the activator the pointer entered */
function onPointerenter(e: PointerEvent): void {
  activator.value = e.currentTarget instanceof Element ? e.currentTarget : undefined;
}

watch(() => hoverComp.value?.isHovering, (isHovering) => {
  if (!isHovering) {
    pressed.value = false;
  }
});

/**
 * A tooltip whose activator is in a popover (like a menu entry) closes with it, as after a press: the pointer may never
 * leave a hidden activator. Its own popover hides at once, not after its leave transition: if that popover opened again
 * meanwhile, the still-open tooltip would be below it in the top layer, with an invalid anchor.
 */
useEventListener(() => (isOpen.value ? activator.value?.closest('[popover]') : undefined), 'beforetoggle', (e: Event) => {
  if ((e as ToggleEvent).newState !== 'closed') {
    return;
  }

  pressed.value = true;
  anchorComp.value?.content?.hidePopover();
});
</script>
