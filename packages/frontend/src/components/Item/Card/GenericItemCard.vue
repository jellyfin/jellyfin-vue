<template>
  <div
    :class="{
      'uno-m-2': margin
    }">
    <div
      :class="shape"
      class="elevation-2 uno-parent uno-bg-menu has-[>a:focus-visible]:uno-outline-2 has-[>a:focus-visible]:uno-outline-primary has-[>a:focus-visible]:uno-outline-offset-2 has-[>a:focus-visible]:uno-outline-solid">
      <!--
        The shape's paint containment clips the link's own focus ring, so the ring is drawn on the shape while the link
        has keyboard focus. The overlays above the link let the pointer through to it except on their content: the
        card's buttons aren't inside the link, so they work as buttons and the rest of the card is a real link.
      -->
      <Component
        :is="to ? 'router-link' : 'div'"
        :to="to"
        class="uno-inset-0 uno-absolute"
        :class="{
          'uno-color-unset uno-decoration-none': to,
          'uno-cursor-pointer': hasClick
        }">
        <JSlot class="align-center card-content uno-flex uno-h-full uno-w-full uno-justify-center !uno-m-0">
          <slot name="image" />
        </JSlot>
      </Component>
      <JOverlay
        v-if="$slots['upper-content']?.({}).length"
        class="uno-p-2 uno-pointer-events-none uno-top-0">
        <span class="uno-flex uno-items-center">
          <slot name="upper-content" />
        </span>
      </JOverlay>
      <!--
        Shown while the card is hovered (the layer itself lets the pointer through, so it can't be hovered) or while
        something inside it has the keyboard focus. A plain element, not a JOverlay: the components in its slots that
        listen to their parent component's root (like ItemMenu's right click) must get the card's.
      -->
      <div
        v-if="overlay && canHover"
        class="uno-bg-background/50 uno-opacity-0 uno-grid uno-grid-rows-[1fr_auto_1fr] uno-pointer-events-none uno-transition-opacity uno-content-end uno-inset-0 uno-absolute uno-z-50 has-[:focus-visible]:uno-opacity-100 parent-hover:media-mouse:uno-opacity-100">
        <!--
          Bottom-aligned 1fr/auto/1fr rows: the centre content is centred on the card when there's room and pushed up
          by the bottom buttons (which wrap on narrow cards) when there isn't; a card too short overflows at the top,
          keeping the buttons at its bottom edge. Only the centre content and each button take the pointer, so wrapped
          rows leave no dead gap over the link.
        -->
        <span class="uno-flex uno-row-start-2 uno-items-center uno-justify-center">
          <span class="uno-pointer-events-auto">
            <slot name="center-content" />
          </span>
        </span>
        <span class="uno-m-2 uno-flex uno-flex-wrap uno-row-start-3 uno-self-end uno-justify-end [&>*]:uno-pointer-events-auto">
          <slot name="bottom-content" />
        </span>
      </div>
      <VProgressLinear
        v-if="
          !isNil(progress) && progress > 0
        "
        :model-value="progress"
        absolute
        location="bottom"
        class="uno-pointer-events-none uno-z-50" />
    </div>
    <div
      v-if="$slots.title || ($slots.title && $slots.subtitle)"
      class="uno-mt-2 uno-px-1 uno-text-center uno-text-nowrap uno-text-ellipsis uno-overflow-hidden">
      <a class="font-weight-medium text-truncate uno-block">
        <slot name="title" />
      </a>
      <a class="v-card-subtitle">
        <slot
          name="subtitle" />
      </a>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useAttrs, computed } from 'vue';
import { isNil } from '@jellyfin-vue/shared/validation';
import { canHover } from '#/store/index.ts';
import type { CardShapes } from '#/utils/items.ts';

const { shape, progress, overlay, to, margin } = defineProps<{
  shape: CardShapes;
  /**
   * Progress to show in the bottom of the image
   */
  progress?: number;
  /**
   * Whether to show an overlay on hover
   */
  overlay?: boolean;
  /**
   * By default, the overlay DOM will be destroyed as soon as hover ends.
   * However, you can override that behaviour with this prop.
   */
  forceOverlay?: boolean;
  /**
   * Whether clicking on the card should navigate to a link
   */
  to?: string;
  /**
   * Whether to apply a margin to the card
   */
  margin?: boolean;
}>();

const attrs = useAttrs();

const hasClick = computed(() => !!attrs.onClick);
</script>

<style scoped>
.portrait-card {
  position: relative;
  padding-bottom: 150%;
  contain: strict;
  border-radius: 0.3em;
}

.thumb-card {
  position: relative;
  padding-bottom: 56.25%;
  contain: strict;
  border-radius: 0.3em;
}

.square-card {
  position: relative;
  padding-bottom: 100%;
  contain: strict;
  border-radius: 0.3em;
}

.card-upper-content {
  position: absolute;
  right: 0.5em;
  top: 0.5em;
  gap: 0.3em;
}

.card-content {
  overflow: hidden;
  contain: strict;
  background-size: cover;
  background-repeat: no-repeat;
  background-clip: content-box;
  background-position: center center;
  -webkit-tap-highlight-color: transparent;
}

.card-box {
  text-decoration: none;
  color: unset;
}
</style>
