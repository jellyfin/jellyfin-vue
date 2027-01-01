<template>
  <!--
    Menus are popovers in the top layer: the snackbar stays above them, as with Vuetify's stacking, in a layer of its
    own: an empty manual popover (no box, no clicks) raised to the top of the top layer when a message comes and
    whenever another popover opens while it shows one, and hidden once the message is gone.
  -->
  <div
    ref="layer"
    popover="manual"
    class="uno-p-0 uno-border-0 uno-bg-transparent uno-pointer-events-none uno-overflow-visible">
    <VSnackbar
      v-model="model"
      :color="state.color"
      location="bottom left"
      attach
      eager
      v-bind="{ onAfterLeave: lower }">
      {{ state.message }}
    </VSnackbar>
  </div>
</template>

<script lang="ts">
import { reactive, computed, useTemplateRef, watch } from 'vue';

interface SnackbarState {
  message: string;
  color: string;
}

const state = reactive({
  message: '',
  color: ''
});

/**
 * Display a notification to the user using a snackbar message located at
 * the bottom left of the frontend
 */
export function useSnackbar(message: string, color: string): void {
  state.color = color;
  state.message = message;
}
</script>

<script setup lang="ts">
import { useEventListener } from '@vueuse/core';

const model = computed({
  get: () => state.message !== '',
  set(newValue) {
    if (newValue) {
      return;
    }

    state.message = '';
    state.color = '';
  }
});
const layer = useTemplateRef<HTMLElement>('layer');

/** Shows the snackbar's layer at the top of the top layer (again, when it's already shown) */
function raise(): void {
  const element = layer.value;

  if (!element) {
    return;
  }

  if (element.matches(':popover-open')) {
    element.hidePopover();
  }

  element.showPopover();
}

const lower = (): void => {
  const element = layer.value;

  if (!model.value && element?.matches(':popover-open')) {
    element.hidePopover();
  }
};

watch(model, (shown) => {
  if (shown) {
    raise();
  }
}, { flush: 'post' });

useEventListener(() => (model.value ? document : undefined), 'toggle', (e: Event) => {
  if (e.target !== layer.value && (e as ToggleEvent).newState === 'open') {
    raise();
  }
}, { capture: true });
</script>
