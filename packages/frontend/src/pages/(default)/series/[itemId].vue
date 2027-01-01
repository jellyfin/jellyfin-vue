<template>
  <ItemCols>
    <template #left>
      <VRow
        justify="center"
        justify-md="start">
        <VCol
          cols="7"
          md="3">
          <ItemCard :item="item" />
        </VCol>
        <VCol
          cols="12"
          md="9">
          <h1
            class="text-h4"
            :class="{ 'uno-text-center': !$vuetify.display.mdAndUp }">
            {{ item.Name }}
          </h1>
          <h2
            v-if="item.OriginalTitle && item.OriginalTitle !== item.Name"
            class="text-subtitle-1"
            :class="{ 'uno-text-center': !$vuetify.display.mdAndUp }">
            {{ item.OriginalTitle }}
          </h2>
          <div
            class="text-caption text-h4 uno-font-medium uno-mt-2"
            :class="{ 'uno-text-center': !$vuetify.display.mdAndUp }">
            <MediaInfo
              :item="item"
              year
              runtime
              rating
              ends-at />
          </div>
          <VRow
            ref="actions"
            class="uno-my-4 uno-items-center"
            :class="{
              'uno-justify-center': !$vuetify.display.mdAndUp,
              'uno-ml-0': $vuetify.display.mdAndUp
            }">
            <PlayButton
              class="uno-mr-2"
              :item="item" />
            <LikeButton
              :item="item"
              class="uno-mr-2" />
            <MarkPlayedButton
              :item="item"
              class="uno-mr-2" />
            <ItemMenu
              :item="item"
              :context-target="actions?.$el" />
          </VRow>
          <VCol
            cols="12"
            md="10">
            <VRow
              v-if="item && item.GenreItems && item.GenreItems.length"
              align="center">
              <VCol
                :cols="12"
                :sm="2"
                class="uno-px-0 uno-truncate">
                <label class="text--secondary">{{ $t('genres') }}</label>
              </VCol>
              <VCol
                class="uno-px-0"
                :cols="12"
                :sm="10">
                <VSlideGroup>
                  <VSlideGroupItem
                    v-for="(genre, index) in item.GenreItems"
                    :key="`genre-${genre.Id}`">
                    <VChip
                      size="small"
                      link
                      :class="{ 'uno-ml-2': index > 0 }"
                      :to="`/genre/${genre.Id}?type=${item.Type}`">
                      {{ genre.Name }}
                    </VChip>
                  </VSlideGroupItem>
                </VSlideGroup>
              </VCol>
            </VRow>
            <VRow
              v-if="item && directors.length && !$vuetify.display.smAndUp"
              align="center">
              <VCol
                :cols="12"
                :sm="2"
                class="mt-sm-3 py-sm-0 uno-px-0 uno-truncate">
                <label class="text--secondary">{{ $t('directing') }}</label>
              </VCol>
              <VCol
                :cols="12"
                :sm="10">
                <VRow dense>
                  <VCol
                    v-for="director in directors"
                    :key="director.Id"
                    cols="auto">
                    <VChip
                      size="small"
                      link
                      :to="getItemDetailsLink(director, 'Person')">
                      {{ director.Name }}
                    </VChip>
                  </VCol>
                </VRow>
              </VCol>
            </VRow>
            <VRow
              v-if="item && writers.length && !$vuetify.display.smAndUp"
              align="center">
              <VCol
                :cols="12"
                :sm="2"
                class="mt-sm-3 py-sm-0 uno-px-0 uno-truncate">
                <label class="text--secondary">{{ $t('writing') }}</label>
              </VCol>
              <VCol
                :cols="12"
                :sm="10">
                <VRow dense>
                  <VCol
                    v-for="writer in writers"
                    :key="writer.Id"
                    cols="auto">
                    <VChip
                      size="small"
                      link
                      :to="getItemDetailsLink(writer, 'Person')">
                      {{ writer.Name }}
                    </VChip>
                  </VCol>
                </VRow>
              </VCol>
            </VRow>
          </VCol>
          <div>
            <p
              v-if="item.Taglines && item.Taglines.length"
              class="text-subtitle-1 uno-truncate">
              {{ item.Taglines[0] }}
            </p>
            <p
              v-if="item.Overview"
              class="item-overview">
              <JSafeHtml
                :html="item.Overview"
                markdown />
            </p>
          </div>
        </VCol>
      </VRow>
      <VRow>
        <VCol cols="12">
          <SeasonTabs
            v-if="item.Type === 'Series'"
            :seasons
            :season-episodes />
        </VCol>
      </VRow>
    </template>
    <template #right>
      <div v-if="crew.length">
        <h2 class="text-h6 text-sm-h5">
          {{ $t('crew') }}
        </h2>
        <PeopleList :items="crew" />
      </div>
      <div v-if="actors.length">
        <h2 class="text-h6 text-sm-h5">
          {{ $t('cast') }}
        </h2>
        <PeopleList :items="actors" />
      </div>
      <RelatedItems
        :related-items="relatedItems"
        vertical />
    </template>
  </ItemCols>
</template>

<script setup lang="ts">
import type {
  BaseItemDto,
  BaseItemPerson
} from '@jellyfin/sdk/lib/generated-client';
import { getLibraryApi } from '@jellyfin/sdk/lib/utils/api/library-api';
import { computed, useTemplateRef } from 'vue';
import { useRoute } from 'vue-router';
import { getShowApi } from '@jellyfin/sdk/lib/utils/api/show-api';
import { getItemDetailsLink, getMergedCrew } from '#/utils/items.ts';
import { useBaseItem } from '#/composables/apis.ts';
import { useItemBackdrop } from '#/composables/backdrop.ts';
import { useItemPageTitle } from '#/composables/page-title.ts';

const actions = useTemplateRef('actions');

const route = useRoute('/(default)/series/[itemId]');

const [{ data: item }, { data: relatedItems }, { data: seasons }] = await Promise.all([
  useBaseItem(getLibraryApi, 'getItem')(() => ({
    itemId: route.params.itemId
  })),
  useBaseItem(getLibraryApi, 'getSimilarItems')(() => ({
    itemId: route.params.itemId,
    limit: 5
  })),
  useBaseItem(getShowApi, 'getSeasons')(() => ({
    seriesId: route.params.itemId
  }))
]);

const seasonsData = await Promise.all(seasons.value.map(s =>
  useBaseItem(getLibraryApi, 'getItems')(() => ({
    parentId: s.Id
  }))
));

const seasonEpisodes = computed(() => {
  const map = new Map<BaseItemDto['Id'], BaseItemDto[]>();

  for (let i = 0; i < seasons.value.length; i++) {
    map.set(seasons.value[i]!.Id, seasonsData[i]!.data.value);
  }

  return map;
});

const crew = computed<BaseItemPerson[]>(() =>
  getMergedCrew(item.value.People ?? [])
);

const actors = computed<BaseItemPerson[]>(() =>
  (item.value.People ?? [])
    .filter(person => person.Type === 'Actor')
    .slice(0, 10)
);

const directors = computed(() =>
  crew.value.filter(person => person.Type === 'Director')
);

const writers = computed(() =>
  crew.value.filter(person => person.Type === 'Writer')
);

useItemPageTitle(item);
useItemBackdrop(item);
</script>
