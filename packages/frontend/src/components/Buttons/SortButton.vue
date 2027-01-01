<template>
  <VBtn
    icon
    :disabled="disabled"
    @click="emit('change', model[0] ?? ItemSortBy.SortName, !ascending)">
    <JIcon
      v-if="ascending"
      :class="ascending ? 'i-mdi:sort-ascending' : 'i-mdi:sort-descending'" />
  </VBtn>
  <JMenu :disabled="disabled">
    <VBtn class="uno-my-2">
      {{ !$vuetify.display.smAndDown ? sortingLabel : undefined }}
      <JIcon
        v-if="!$vuetify.display.smAndDown"
        class="i-mdi:menu-down" />
      <JIcon
        v-else-if="model.length === 0 || model[0] === items[0].value"
        class="i-mdi:sort-alphabetical-variant" />
      <JIcon
        v-else-if="model[0] === items[1].value"
        class="i-mdi:numeric-9-plus-box-outline" />
      <JIcon
        v-else-if="model[0] === items[2].value"
        class="i-mdi:calendar-range" />
    </VBtn>
    <template #content>
      <VList
        v-model:selected="model"
        :items="items"
        class="filter-content"
        v-bind="{ autofocus: true }"
        @update:selected="emit('change', model[0] ?? ItemSortBy.SortName, ascending)" />
    </template>
  </JMenu>
</template>

<script setup lang="ts">
import { ItemSortBy } from '@jellyfin/sdk/lib/generated-client';
import { computed, ref } from 'vue';
import { useTranslation } from 'i18next-vue';

const { ascending, disabled } = defineProps<{ ascending: boolean; disabled?: boolean }>();
const emit = defineEmits<{
  change: [sortBy: ItemSortBy, ascendingOrder: boolean];
}>();

const { t } = useTranslation();

const model = ref<ItemSortBy[]>([]);

const items = computed<{ title: string; value: ItemSortBy }[]>(() => [
  { title: t('name'), value: ItemSortBy.SortName },
  { title: t('rating'), value: ItemSortBy.CommunityRating },
  { title: t('releaseDate'), value: ItemSortBy.PremiereDate },
  { title: t('dateAdded'), value: ItemSortBy.DateCreated },
  { title: t('datePlayed'), value: ItemSortBy.DatePlayed },
  { title: t('parentalRating'), value: ItemSortBy.OfficialRating },
  { title: t('playCount'), value: ItemSortBy.PlayCount },
  { title: t('runtime'), value: ItemSortBy.Runtime }
]);

const sortingLabel = computed(() =>
  t('sortByType', {
    type:
      model.value.length === 0
        ? items.value[0].title
        : items.value.find(x => x.value === model.value[0])?.title
  })
);
</script>
