<template>
  <template v-if="isSupported">
    <JSlot :style="{ 'anchor-name': anchorName }">
      <slot />
    </JSlot>
    <JAnchorContent
      ref="content"
      :anchor="anchorName"
      :position
      :open
      :offset
      :in-place
      :popover
      :invoked
      :transition-props
      v-bind="$attrs">
      <slot name="content" />
    </JAnchorContent>
  </template>
  <slot v-else />
</template>

<script setup lang="ts">
import { computed, useId, useTemplateRef } from 'vue';
import JSlot from '../JSlot.vue';
import type { JTransitionProps } from '../JTransition.vue';
import JAnchorContent from './JAnchorContent.vue';
import type { JAnchorProps } from '#/types.d.ts';

/**
 * An anchor (the default slot) and its content (the `content` slot) placed next to it, right after it in the
 * document. To place content elsewhere in the document (in a <Teleport>) or next to another anchor, use
 * JAnchorContent.
 */
defineOptions({ inheritAttrs: false });

const { position = 'bottom', open, offset = 0, inPlace, popover = 'manual', invoked, transitionProps } = defineProps<JAnchorProps & {
  /**
   * Props of the JTransition used to show and hide the content. When omitted, JTransition's
   * defaults are used. Pass `{ disabled: true }` to show and hide the content instantly.
   */
  transitionProps?: JTransitionProps;
}>();
const anchorName = `--${useId()}`;
const contentRef = useTemplateRef('content');

defineExpose({
  content: computed(() => contentRef.value?.content)
});
</script>
