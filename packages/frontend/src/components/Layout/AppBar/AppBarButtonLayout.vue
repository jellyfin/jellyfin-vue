<template>
  <JTooltip position="bottom">
    <VBtn
      class="uno-m-1 uno-self-center"
      icon
      size="small"
      variant="elevated"
      v-bind="$attrs">
      <slot name="icon" />
    </VBtn>
    <template
      v-if="$slots.tooltip"
      #content>
      <slot name="tooltip" />
    </template>
  </JTooltip>
</template>

<script setup lang="ts">
defineOptions({ inheritAttrs: false });
</script>
