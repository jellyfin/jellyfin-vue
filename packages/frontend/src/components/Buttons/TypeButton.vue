<template>
  <JMenu>
    <VBtn
      :icon="$vuetify.display.smAndDown"
      class="uno-my-2">
      {{
        $vuetify.display.smAndDown || items.length === 0
          ? undefined
          : items.find((i) => i.value === model)?.title ?? items[0].title
      }}
      <JIcon
        :class="{
          'i-mdi:menu-down': !$vuetify.display.smAndDown,
          'i-mdi:eye': $vuetify.display.smAndDown
        }" />
    </VBtn>
    <template #content>
      <VList
        :selected="model ? [model] : []"
        :items="items"
        mandatory
        v-bind="{ autofocus: true }"
        @update:selected="model = $event[0]" />
    </template>
  </JMenu>
</template>

<script setup lang="ts">
import type { BaseItemDto, BaseItemKind } from '@jellyfin/sdk/lib/generated-client';
import { computed } from 'vue';
import { useTranslation } from 'i18next-vue';

const { type } = defineProps<{
  type: BaseItemDto['CollectionType'];
}>();

/**
 * The list is `mandatory`: choosing the selected type again keeps it instead of deselecting it.
 */
const model = defineModel<BaseItemKind | undefined>({ required: true });

const { t } = useTranslation();

const items = computed<{ title: string; value: BaseItemKind }[]>(() => {
  switch (type) {
    case 'movies': {
      return [
        { title: t('movies'), value: 'Movie' },
        { title: t('collections'), value: 'BoxSet' },
        { title: t('actors'), value: 'Person' },
        { title: t('genres'), value: 'Genre' },
        { title: t('studios'), value: 'Studio' }
      ];
    }
    case 'music': {
      return [
        { title: t('albums'), value: 'MusicAlbum' },
        { title: t('artists'), value: 'MusicArtist' },
        { title: t('genres'), value: 'MusicGenre' }
      ];
    }
    case 'tvshows': {
      return [
        { title: t('series'), value: 'Series' },
        { title: t('actors'), value: 'Person' },
        { title: t('genres'), value: 'Genre' },
        { title: t('networks'), value: 'Studio' }
      ];
    }
    default: {
      return [];
    }
  }
});
</script>
