<template>
  <!--
    appear and persisted always take precedence over the passed props:
    - appear: content that is open from the start must also be shown (and promoted to the top layer)
    - persisted: the content is toggled with v-show, so the transition hooks must only run when it changes.
      Vue's template compiler only adds it when the built-in <Transition> and its v-show child are in the
      same template, which isn't the case through JTransition (it's part of Vue's BaseTransitionProps)

    Unless it's rendered in place, the content is in the top layer, so it escapes the overflow, transforms and
    stacking contexts of the anchor's ancestors. Like Vuetify's overlays, it only flips to the opposite side when
    it doesn't fit, shifting inside the available area otherwise. It may have to flip both its side and its edge
    (a menu that starts at its anchor's start edge, near the viewport's end and bottom).
  -->
  <JTransition
    v-if="isSupported"
    v-bind="transitionProps"
    :popover="invoked && !inPlace"
    appear
    persisted
    @enter="show"
    @after-leave="hide">
    <span
      v-show="open || invoked"
      ref="content"
      :popover="inPlace ? undefined : popover"
      class="uno-[position-try-fallbacks:flip-block,flip-inline,flip-block_flip-inline]"
      :class="{ 'uno-absolute': inPlace }"
      :style="{
        'position-anchor': anchor,
        // eslint-disable-next-line css/no-unknown-property
        'position-area': positionArea,
        'margin': `${offset}px`,
      }"
      v-bind="$attrs">
      <slot />
    </span>
  </JTransition>
</template>

<script lang="ts">
/**
 * position-area is the newest feature used here: every engine that supports it also
 * supports anchor-name, position-try-fallbacks and the Popover API
 */
export const isSupported = CSS.supports('position-area', 'bottom');
</script>

<script setup lang="ts">
import { computed, useTemplateRef } from 'vue';
import JTransition, { type JTransitionProps } from '../JTransition.vue';
import type { JAnchorContentProps } from '#/types.d.ts';

/**
 * The content placed next to an anchor with CSS anchor positioning (JAnchor renders it next to its own anchor).
 * Use it directly to place content next to an anchor that isn't JAnchor's default slot (an invoker, or a name given
 * elsewhere) and to choose where it lives in the document: wrap it in a <Teleport> when its anchor's ancestors must
 * not see its events or styles.
 */
defineOptions({ inheritAttrs: false });

const { anchor, position = 'bottom', align = 'center', open, offset = 0, inPlace, popover = 'manual', invoked, transitionProps } = defineProps<JAnchorContentProps & {
  transitionProps?: JTransitionProps;
}>();
const content = useTemplateRef<HTMLElement>('content');
/**
 * Start-aligned, the content spans from the anchor's start edge towards its end. The values are in the content's own
 * writing mode (self-), so they follow its `dir`.
 */
const startAligned = {
  top: 'self-block-start span-self-inline-end',
  bottom: 'self-block-end span-self-inline-end',
  left: 'self-inline-start span-self-block-end',
  right: 'self-inline-end span-self-block-end'
};
const positionArea = computed(() => (align === 'start' ? startAligned[position] : position));

const show = (el: Element) => {
  if (!inPlace) {
    (el as HTMLElement).showPopover();
  }
};

/**
 * The popover is hidden once the leave transition finishes, so it stays in the top layer while fading out
 */
const hide = (el: Element) => {
  if (!inPlace) {
    (el as HTMLElement).hidePopover();
  }
};

defineExpose({
  content
});
</script>
