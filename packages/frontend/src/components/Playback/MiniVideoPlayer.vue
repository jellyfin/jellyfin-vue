<template>
  <!--
    The layer is the area fixed elements are placed in (the viewport, without its scrollbars and their gutters):
    the player is placed (and measured) inside it.
    While its video is in picture-in-picture, the player is hidden, but kept (and the video in it) so the playback
    goes on.
    Its padding is the gap the player keeps by default to the corner it's placed from, and the step of the arrow
    keys: the frame is positioned (absolutely) in the layer's padding box, so the padding doesn't stop it from
    reaching the layer's edges.
  -->
  <div
    v-show="!isPictureInPicture"
    ref="layerRef"
    class="uno-p-8 uno-pointer-events-none uno-inset-0 uno-fixed uno-z-2000">
    <div
      ref="frameRef"
      class="uno-max-w-full uno-absolute"
      :style="frameInsets">
      <!--
        The player is dragged from any point that is not a button (but the grip), and resized with the browser's
        handle, shown while a mouse is over the player (and kept while it's being dragged): only its width, the height
        is the video's, which fills the width. The controls are stacked over the video in the flow (instead of
        positioned out of it), so they set the player's minimum width (and height).
      -->
      <div
        ref="containerRef"
        class="uno-grid uno-max-w-full uno-min-w-min uno-w-100 uno-cursor-move uno-pointer-events-auto uno-overflow-hidden uno-touch-none [&_video]:uno-h-auto [&_video]:uno-w-full *:uno-[grid-area:1/1] hover:media-mouse:uno-resize-x"
        :class="{ 'uno-resize-x': resize }"
        @click="onClick">
        <!--
          Where the pointer can't hover (touch screens), a tap on the player reveals the controls for a while; hidden
          there, they take no pointer events, so the player drags from any point and the revealing tap can't press
          one. The playback controls sit in the middle row: centred on the video when there's room, under the top row
          when there isn't.
        -->
        <JOverlay
          ref="overlayRef"
          scrim
          hover
          :data-revealed="String(controlsRevealed)"
          class="uno-grid uno-grid-rows-[1fr_auto_1fr] data-[revealed=true]:uno-bg-background/50 has-[:focus-visible]:uno-bg-background/50 data-[revealed=true]:uno-opacity-100 has-[:focus-visible]:uno-opacity-100 data-[revealed=true]:uno-pointer-events-auto has-[:focus-visible]:uno-pointer-events-auto media-[not_((hover)_and_(pointer:fine))]:uno-pointer-events-none !uno-relative">
          <!-- Like a window's buttons: expand, then close, at the top right corner -->
          <div class="uno-flex uno-flex-row uno-self-start">
            <!--
              Moves the player with the arrow keys. Invisible until it has the keyboard focus: the pointer drags the
              player from anywhere.
            -->
            <VBtn
              ref="gripRef"
              icon
              class="uno-opacity-0 focus-visible:uno-opacity-100"
              :aria-label="t('moveVideoPlayer')"
              @keydown="onGripKeydown">
              <JIcon class="i-mdi:drag" />
            </VBtn>
            <VSpacer />
            <VBtn
              icon
              @click.passive="playerElement.toggleFullscreenVideoPlayer">
              <JIcon class="i-mdi:arrow-expand-all" />
            </VBtn>
            <VBtn
              icon
              @click.passive="playbackManager.stop">
              <JIcon class="i-mdi:close" />
            </VBtn>
          </div>
          <div
            class="uno-flex uno-flex-row uno-items-center uno-justify-center">
            <VBtn
              icon
              size="large"
              @click.passive="playbackManager.setPreviousItem">
              <JIcon class="i-mdi:skip-previous uno-text-lg" />
            </VBtn>
            <VBtn
              icon
              size="x-large"
              @click.passive="playbackManager.playPause">
              <JIcon
                class="uno-text-2xl"
                :class="{
                  'i-mdi:play': playbackManager.isPaused.value,
                  'i-mdi:pause': !playbackManager.isPaused.value,
                }" />
            </VBtn>
            <VBtn
              icon
              size="large"
              :disabled="!playbackManager.nextItem.value"
              @click.passive="playbackManager.setNextItem">
              <JIcon class="i-mdi:skip-next uno-text-lg" />
            </VBtn>
          </div>
          <div class="uno-flex uno-flex-row uno-self-end uno-justify-end">
            <VBtn
              v-if="isPictureInPictureSupported"
              icon
              :aria-label="t('pictureInPicture')"
              @click="enterPictureInPicture">
              <JIcon class="i-mdi:picture-in-picture-bottom-right" />
            </VBtn>
          </div>
        </JOverlay>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, shallowRef, useTemplateRef, watch, watchEffect } from 'vue';
import { useDraggable, useElementSize, useEventListener, useMounted, useTimeoutFn } from '@vueuse/core';
import { useTranslation } from 'i18next-vue';
import { usePausableEffect } from '@jellyfin-vue/ui-toolkit/composables/use-pausable-effect.ts';
import { useSnackbar } from '#/composables/use-snackbar.ts';
import { mediaElementRef } from '#/store/index.ts';
import { playbackManager } from '#/store/playback-manager.ts';
import { controlsTimeout, playerElement, useVideoContainer } from '#/store/player-element.ts';
import { playbackSettings, type MiniVideoPlayerPosition } from '#/store/settings/playback.ts';

type MiniVideoPlayerPlace = Omit<MiniVideoPlayerPosition, 'width'>;

/**
 * The controls must keep reflecting the playback while the view is frozen during navigations
 */
usePausableEffect(false);

const { t } = useTranslation();
const layerRef = useTemplateRef<HTMLDivElement>('layerRef');
const frameRef = useTemplateRef<HTMLDivElement>('frameRef');
const containerRef = useTemplateRef<HTMLDivElement>('containerRef');
const overlayRef = useTemplateRef('overlayRef');
const gripRef = useTemplateRef('gripRef');
const layerSize = useElementSize(layerRef, undefined, { box: 'border-box' });
const layerContentSize = useElementSize(layerRef);
const gap = computed(() => (layerSize.width.value - layerContentSize.width.value) / 2);
const frameSize = useElementSize(frameRef, undefined, { box: 'border-box' });
/**
 * The place while the player is being dragged or resized, measured from a top corner: while it's resized, the one
 * opposite the resize handle (so that the handle follows the pointer). It's remembered once the gesture ends.
 */
const livePlace = shallowRef<MiniVideoPlayerPlace>();
const place = computed<MiniVideoPlayerPlace>(() => livePlace.value
  ?? playbackSettings.miniVideoPlayerPosition.value
  ?? { x: gap.value, y: gap.value, right: true, bottom: true });
const resize = shallowRef<{ startWidth: number }>();

useVideoContainer(containerRef);

/**
 * The width is set out of the template: the browser's resize handle sets it inline too, and Vue would put the
 * template's value back every time the player renders (like while it's being resized)
 */
watchEffect(() => {
  if (!containerRef.value) {
    return;
  }

  const width = playbackSettings.miniVideoPlayerPosition.value?.width;

  containerRef.value.style.width = width ? `${width}px` : '';
}, { flush: 'post' });

const clamp = (value: number, max: number) => Math.max(0, Math.min(value, max));

const frameInsets = computed(() => {
  const { x, y, right, bottom } = place.value;

  return {
    [right ? 'right' : 'left']: `${clamp(x, layerSize.width.value - frameSize.width.value)}px`,
    [bottom ? 'bottom' : 'top']: `${clamp(y, layerSize.height.value - frameSize.height.value)}px`
  };
});

/** The frame's box, relative to the layer */
function getFrameRect(): DOMRect | undefined {
  const layer = layerRef.value?.getBoundingClientRect();
  const frame = frameRef.value?.getBoundingClientRect();

  return layer && frame && new DOMRect(frame.left - layer.left, frame.top - layer.top, frame.width, frame.height);
}

/** The place of a box (relative to the layer), kept inside the layer and measured from its closest corner */
function toPlace({ left, top, width, height }: DOMRect): MiniVideoPlayerPlace {
  const x = clamp(left, layerSize.width.value - width);
  const y = clamp(top, layerSize.height.value - height);
  const right = x + (width / 2) > layerSize.width.value / 2;
  const bottom = y + (height / 2) > layerSize.height.value / 2;

  return {
    x: right ? layerSize.width.value - width - x : x,
    y: bottom ? layerSize.height.value - height - y : y,
    right,
    bottom
  };
}

/** Remembers a place, with the width the user gave the player (the one remembered, unless a new one is given) */
function savePlace(newPlace: MiniVideoPlayerPlace, width = playbackSettings.miniVideoPlayerPosition.value?.width): void {
  playbackSettings.miniVideoPlayerPosition.value = { ...newPlace, width };
}

/** Remembers where the frame is now, measured from its closest corner */
function rememberPlace(width?: number): void {
  const rect = getFrameRect();

  if (rect) {
    savePlace(toPlace(rect), width);
  }

  livePlace.value = undefined;
}

/** Moves the player with the arrow keys, one step (the layer's padding) at a time */
function onGripKeydown(e: KeyboardEvent): void {
  const directions: Record<string, [number, number] | undefined> = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1]
  };
  const direction = directions[e.key];
  const rect = getFrameRect();

  if (direction && rect) {
    savePlace(toPlace(new DOMRect(
      rect.left + (direction[0] * gap.value),
      rect.top + (direction[1] * gap.value),
      rect.width,
      rect.height
    )));
    e.preventDefault();
  }
}

useDraggable(frameRef, {
  handle: containerRef,
  preventDefault: true,
  onStart: (_, e) => {
    /**
     * The overlay and the video cover the whole player, so the player itself (the handle these events are listened
     * on) is only hit where the browser draws its resize handle: that press resizes it instead
     */
    const rect = getFrameRect();

    if (e.target === e.currentTarget && containerRef.value && rect) {
      resize.value = { startWidth: containerRef.value.getBoundingClientRect().width };
      /**
       * The browser draws the handle at the end of the bottom edge: at its left in right-to-left text
       */
      livePlace.value = getComputedStyle(containerRef.value).direction === 'rtl'
        ? { x: layerSize.width.value - rect.right, y: rect.top, right: true, bottom: false }
        : { x: rect.left, y: rect.top, right: false, bottom: false };

      return false;
    }

    const button = (e.target as Element).closest('button');

    if (button && button !== gripRef.value?.$el) {
      return false;
    }
  },
  onMove: ({ x, y }) => {
    const layer = layerRef.value?.getBoundingClientRect();

    if (layer) {
      livePlace.value = { x: x - layer.left, y: y - layer.top, right: false, bottom: false };
    }
  },
  onEnd: () => {
    if (livePlace.value) {
      rememberPlace();
    }
  }
});

useEventListener(() => (resize.value ? globalThis : undefined), ['pointerup', 'pointercancel'], () => {
  const width = containerRef.value?.getBoundingClientRect().width;

  if (width === undefined || width === resize.value?.startWidth) {
    livePlace.value = undefined;
  } else {
    rememberPlace(width);
  }

  resize.value = undefined;
}, { capture: true });

const controlsRevealed = shallowRef(false);
const controlsTimer = useTimeoutFn(() => {
  controlsRevealed.value = false;
}, controlsTimeout, { immediate: false });

/**
 * A tap reveals the controls where they take no pointer events (where the pointer can't hover), and each tap while
 * they're revealed keeps them longer. Handled on click: revealed on the press or its release, the browsers would send
 * that click to the control just revealed under the finger.
 */
function onClick(): void {
  const overlay = overlayRef.value?.$el as Element | undefined;

  if (controlsRevealed.value || (overlay && getComputedStyle(overlay).pointerEvents === 'none')) {
    controlsRevealed.value = true;
    controlsTimer.start();
  }
}

/**
 * Picture-in-picture is offered only where the browser has it and allows it (it's disabled, for example,
 * by a permissions policy or by the user)
 */
const isPictureInPictureSupported = 'pictureInPictureEnabled' in document && document.pictureInPictureEnabled;
const pictureInPictureElement = shallowRef<Element | undefined>(document.pictureInPictureElement ?? undefined);
const isPictureInPicture = computed(() => Boolean(mediaElementRef.value)
  && pictureInPictureElement.value === mediaElementRef.value);

/**
 * The control that had the focus when the video went into picture-in-picture: hiding the player drops the focus, so
 * the control gets it back when the player shows again.
 */
const focusedControl = shallowRef<HTMLElement>();

useEventListener(document, ['enterpictureinpicture', 'leavepictureinpicture'], (e) => {
  if (e.type === 'enterpictureinpicture') {
    const focused = document.activeElement;

    focusedControl.value = focused instanceof HTMLElement && layerRef.value?.contains(focused) ? focused : undefined;
  }

  pictureInPictureElement.value = document.pictureInPictureElement ?? undefined;
}, { capture: true, passive: true });

/**
 * Once the player shows again, unless something else took the focus meanwhile. v-show shows it after every watcher,
 * and a hidden control can't take the focus, so it waits for the DOM update to end.
 */
watch(isPictureInPicture, async (inPictureInPicture) => {
  const control = focusedControl.value;

  if (inPictureInPicture || !control) {
    return;
  }

  focusedControl.value = undefined;
  await nextTick();

  if (document.activeElement === document.body) {
    control.focus();
  }
});

/**
 * Moves the video to a picture-in-picture window
 */
async function enterPictureInPicture(): Promise<void> {
  if (mediaElementRef.value instanceof HTMLVideoElement) {
    try {
      await mediaElementRef.value.requestPictureInPicture();
    } catch {
      useSnackbar(t('anErrorHappened'), 'error');
    }
  }
}

const isMounted = useMounted();

/**
 * Picture-in-picture ends with the player (the video goes to the full-page player, or the playback stopped). Only a
 * mounted player ends it: one whose navigation was abandoned while its page loaded was never shown.
 */
onBeforeUnmount(async () => {
  if (isMounted.value && document.pictureInPictureElement) {
    await document.exitPictureInPicture();
  }
});
</script>
