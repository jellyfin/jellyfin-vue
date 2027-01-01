<template>
  <JSlot
    v-if="popover && !group"
    :class="popoverClass">
    <slot />
  </JSlot>
  <component
    :is="group ? TransitionGroup : VTransition"
    v-else
    :duration="isDisabled ? 0 : undefined"
    :enter-from-class="hiddenClass"
    :enter-active-class="transitionClass"
    :leave-active-class="transitionClass"
    :leave-to-class="hiddenClass"
    v-bind="$attrs">
    <!-- Transition only supports a single child, so we handle a possible misuse here wrapping if necessary -->
    <span v-if="$slots.default?.({})?.length > 1 && !group">
      <slot />
    </span>
    <slot v-else />
  </component>
</template>

<script lang="ts">
import { Transition, TransitionGroup, type TransitionProps, computed, type DefineComponent } from 'vue';
import type { transitions } from '@jellyfin-vue/configs/uno';
import JSlot from './JSlot.vue';
import { prefersNoMotion, isSlow } from '#/store/index.ts';

interface Props {
  name?: keyof typeof transitions;
  /**
   * If the component needs to be rendered as a TransitionGroup
   */
  group?: boolean;
  /**
   * If the transition should be disabled
   */
  disabled?: boolean;
  /**
   * The child is a popover the browser shows and hides by itself (like one opened by its invoker, `commandfor`):
   * the transition runs with CSS on the popover's states (`:popover-open` and `@starting-style`, with display and
   * overlay as discrete properties) instead of Vue's <Transition>, which never sees it change. Not with `group`.
   * Where there's no `overlay` property (Firefox 159), the popover leaves the top layer as soon as it's hidden, so
   * it's hidden without a transition there.
   */
  popover?: boolean;
}

export type JTransitionProps = TransitionProps & Props;
const forcedDisable = computed(() => prefersNoMotion.value || isSlow.value);
</script>

<script setup lang="ts">
defineOptions({ inheritAttrs: false });

const { name = 'fade', group, disabled, popover } = defineProps<Props>();
// https://github.com/vuejs/language-tools/issues/4814#issuecomment-2336324561
const VTransition = Transition as unknown as DefineComponent<TransitionProps>;
/**
 * When disabled, no transition classes are applied: otherwise, their CSS transitions would start anyway
 * and keep running after the classes are removed. The duration of 0 still ends the transition
 * in the next tick, like a regular one (css: false would end it synchronously instead, which
 * breaks out-in transitions like RouteTransition's).
 *
 * An empty string is used since Vue applies its default classes (v-enter-from...) for undefined values.
 */
const isDisabled = computed(() => forcedDisable.value || disabled);
/**
 * Important, so they win over the element's own classes.
 */
const transitionClass = computed(() => (isDisabled.value ? '' : `!uno-transition-${name}`));
const hiddenClass = computed(() => (isDisabled.value ? '' : '!uno-transition-hidden'));
/**
 * Not important, unlike Vue's classes: its selectors (`:not(:popover-open)`, `:popover-open` in @starting-style)
 * already win over the popover's own classes, and an important transitioned property keeps Chromium from running the
 * transition on the compositor.
 */
const popoverClass = computed(() => (isDisabled.value
  ? undefined
  : `${transitionClass.value} uno-transition-discrete not-open:uno-transition-hidden starting:open:uno-transition-hidden`));
</script>
