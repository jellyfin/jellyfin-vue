<template>
  <div>
    <VAppBar
      density="compact"
      flat>
      <span class="text-h6 uno-hidden uno-min-[960px]:block">
        {{ library.Name }}
      </span>
      <VChip
        size="small"
        class="uno-m-2 uno-hidden uno-min-[960px]:flex">
        <template v-if="loading && items.length === lazyLoadLimit && initialId === route.params.itemId">
          {{ t('lazyLoading', { value: items.length }) }}
        </template>
        <JProgressCircular
          v-else-if="loading"
          indeterminate
          class="uno-h-full" />
        <template v-else>
          {{ items.length ?? 0 }}
        </template>
      </VChip>
      <VDivider

        vertical
        inset
        class="uno-mx-2 uno-hidden uno-min-[960px]:flex" />
      <TypeButton
        v-if="hasViewTypes"
        v-model="viewType"
        :type="library.CollectionType" />
      <VDivider
        v-if="isSortable && hasViewTypes"
        inset
        vertical
        class="uno-mx-2" />
      <SortButton
        v-if="isSortable"
        :ascending="sortAscending"
        @change="onChangeSort" />
      <FilterButton
        v-if="library && viewType && isSortable"
        :item="library"
        @change="onChangeFilter" />
      <VSpacer />
      <PlayButton
        v-if="library"
        :item="library"
        shuffle />
      <PlayButton
        v-if="library"
        :item="library" />
    </VAppBar>
    <VContainer>
      <ItemGrid
        :items="items">
        <h1
          v-if="!hasFilters"
          class="text-h5">
          {{ hasFilters ? t('libraryEmptyFilters') : t('libraryEmpty') }}
        </h1>
      </ItemGrid>
    </VContainer>
    <ScrollToTopButton />
  </div>
</template>

<script setup lang="ts">
import {
  BaseItemKind, ItemSortBy, SortOrder
} from '@jellyfin/sdk/lib/generated-client';
import { getArtistApi } from '@jellyfin/sdk/lib/utils/api/artist-api';
import { getGenreApi } from '@jellyfin/sdk/lib/utils/api/genre-api';
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api';
import { getPersonApi } from '@jellyfin/sdk/lib/utils/api/person-api';
import { getStudioApi } from '@jellyfin/sdk/lib/utils/api/studio-api';
import { computed, onBeforeMount, ref, shallowRef, watch } from 'vue';
import { useTranslation } from 'i18next-vue';
import { useRoute } from 'vue-router';
import { apiRequest, useBaseItem } from '#/composables/apis.ts';
import type { Filters } from '#/components/Buttons/FilterButton.vue';
import { useItemPageTitle } from '#/composables/page-title.ts';

const { t } = useTranslation();
const route = useRoute('/(default)/library/[itemId]');

const lazyLoadLimit = 50;
const initialId = route.params.itemId;
const COLLECTION_TYPES_MAPPINGS: Record<string, BaseItemKind> = {
  tvshows: BaseItemKind.Series,
  movies: BaseItemKind.Movie,
  books: BaseItemKind.Book,
  music: BaseItemKind.MusicAlbum,
  boxsets: BaseItemKind.BoxSet
};

/**
 * The type chosen, with the library it was chosen in: the page is reused between libraries, and each one opens on its own
 * default view
 */
const chosenType = shallowRef<{ library: string; kind: BaseItemKind }>();
const sortBy = shallowRef<ItemSortBy>();
const sortAscending = shallowRef(true);
const queryLimit = shallowRef<number | undefined>(lazyLoadLimit);
const noFilters = (): Filters => ({
  status: [],
  features: [],
  genres: [],
  ratings: [],
  types: [],
  years: []
});
const filters = ref<Filters>(noFilters());

/**
 * Updates sort value when it is changed
 */
function onChangeSort(sort: ItemSortBy, ascending: boolean): void {
  sortBy.value = sort;
  sortAscending.value = ascending;
}

/**
 * Updates filters when they are changed
 */
function onChangeFilter(changedFilters: Filters): void {
  filters.value = changedFilters;
}

const { data: libraryQuery } = await useBaseItem(getLibraryApi, 'getItems')(() => ({
  ids: [route.params.itemId]
}));
const library = computed(() => libraryQuery.value[0]!);
const viewType = computed({
  get() {
    if (chosenType.value?.library === route.params.itemId) {
      return chosenType.value.kind;
    }

    return library.value.CollectionType ? COLLECTION_TYPES_MAPPINGS[library.value.CollectionType] : undefined;
  },
  set(newVal) {
    chosenType.value = newVal ? { library: route.params.itemId, kind: newVal } : undefined;
  }
});

const hasFilters = computed(() =>
  Object.values(filters.value).some(({ length }) => length > 0)
);
const hasViewTypes = computed(
  () =>
    library.value.CollectionType === 'movies'
    || library.value.CollectionType === 'music'
    || library.value.CollectionType === 'tvshows'
);
const isSortable = computed(
  () =>
    viewType.value
    /**
     * Not everything is sortable, so depending on what we're showing, we need to hide the sort menu.
     * Reusing this as "isFilterable" too, since these seem to go hand in hand for now.
     */
    && ![
      'MusicArtist',
      'Person',
      'Genre',
      'MusicGenre',
      'Studio'
    ].includes(viewType.value)
);

/**
 * Sort and filters live in buttons that are unmounted when the type isn't sortable, so the page forgets them too:
 * what the buttons show is what the page sends.
 */
watch(isSortable, (sortable) => {
  if (sortable) {
    return;
  }

  sortBy.value = undefined;
  sortAscending.value = true;
  filters.value = noFilters();
});

const recursive = computed(() =>
  library.value.CollectionType === 'homevideos'
  || library.value.Type === 'Folder'
  || (library.value.Type === 'CollectionFolder'
    && !('CollectionType' in library.value))
    ? undefined
    : true
);

const parentId = computed(() => library.value.Id);

/**
 * Each view type has its own endpoint, which only gets the parameters it accepts.
 * Sorting and filtering are hidden for the ones that aren't getItems, so they're not sent to them.
 */
const { loading, data: items } = await useBaseItem(() => {
  const baseParams = {
    parentId: parentId.value,
    limit: queryLimit.value
  } as const;

  switch (viewType.value) {
    case 'MusicArtist': {
      return apiRequest(getArtistApi, 'getArtists', baseParams);
    }
    case 'Person': {
      return apiRequest(getPersonApi, 'getPersons', {
        ...baseParams,
        personTypes: ['Actor']
      });
    }
    case 'Genre':
    case 'MusicGenre': {
      return apiRequest(getGenreApi, 'getGenres', baseParams);
    }
    case 'Studio': {
      return apiRequest(getStudioApi, 'getStudios', baseParams);
    }
    default: {
      return apiRequest(getLibraryApi, 'getItems', {
        ...baseParams,
        includeItemTypes: viewType.value ? [viewType.value] : undefined,
        sortOrder: [sortAscending.value ? SortOrder.Ascending : SortOrder.Descending],
        sortBy: [sortBy.value ?? ItemSortBy.SortName],
        recursive: recursive.value,
        filters: filters.value.status,
        genres: filters.value.genres,
        years: filters.value.years,
        officialRatings: filters.value.ratings,
        hasSubtitles: filters.value.features.includes('HasSubtitles') || undefined,
        hasTrailer: filters.value.features.includes('HasTrailer') || undefined,
        hasSpecialFeature: filters.value.features.includes('HasSpecialFeature') || undefined,
        hasThemeSong: filters.value.features.includes('HasThemeSong') || undefined,
        hasThemeVideo: filters.value.features.includes('HasThemeVideo') || undefined,
        isHd: filters.value.types.includes('isHD') || undefined,
        is4K: filters.value.types.includes('is4K') || undefined,
        is3D: filters.value.types.includes('is3D') || undefined
      });
    }
  }
});

useItemPageTitle(library);

/**
 * We fetch the 1st 50 items and, after mount, we fetch the rest.
 */
onBeforeMount(() => {
  queryLimit.value = undefined;
});
</script>

<style scoped>
.empty-card-container {
  max-height: 90vh;
  overflow: hidden;
  mask-image: linear-gradient(to bottom, rgba(0, 0, 0, 0.5), rgba(0, 0, 0, 0));
}

.empty-message {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
}
</style>
