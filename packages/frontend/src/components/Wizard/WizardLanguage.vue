<template>
  <div>
    <VSelect
      v-model="uiCulture"
      :loading="loading"
      variant="outlined"
      :label="t('preferredLanguage')"
      :rules="SomeItemSelectedRule"
      item-title="Name"
      item-value="Value"
      :items="culturesList"
      :disabled="loading" />
    <VBtn
      color="primary"
      variant="elevated"
      :loading="loading"
      @click="setLanguage">
      {{ t('next') }}
    </VBtn>
  </div>
</template>

<script setup lang="ts">
import type {
  LocalizationOption,
  StartupConfigurationDto
} from '@jellyfin/sdk/lib/generated-client';
import { getLocalizationApi } from '@jellyfin/sdk/lib/utils/api/localization-api';
import { getStartupApi } from '@jellyfin/sdk/lib/utils/api/startup-api';
import { onMounted, ref } from 'vue';
import { useTranslation } from 'i18next-vue';
import { SomeItemSelectedRule } from '@jellyfin-vue/shared/validation';
import { remote } from '#/plugins/remote/index.ts';
import { useSnackbar } from '#/composables/use-snackbar.ts';
import { clientSettings } from '#/store/settings/client.ts';

const emit = defineEmits<{
  'step-complete': [];
}>();

const { t } = useTranslation();

const uiCulture = ref('en-US');
const culturesList = ref<LocalizationOption[]>([]);
const initialConfig = ref<StartupConfigurationDto>();
const loading = ref(false);

/**
 * Load the intiial server information
 */
onMounted(async () => {
  loading.value = true;

  const api = remote.sdk.oneTimeSetup(
    remote.auth.currentServer.value?.PublicAddress ?? ''
  );

  try {
    initialConfig.value = (
      await getStartupApi(api).getStartupConfiguration()
    ).data;

    uiCulture.value = initialConfig.value.UICulture ?? 'en-US';

    culturesList.value = (
      await getLocalizationApi(api).getLocalizationOptions()
    ).data;
  } catch (error) {
    console.error(error);
  } finally {
    loading.value = false;
  }
});

/**
 * Set the language locale of the server
 */
async function setLanguage(): Promise<void> {
  loading.value = true;

  const api = remote.sdk.oneTimeSetup(
    remote.auth.currentServer.value?.PublicAddress ?? ''
  );

  try {
    await clientSettings.applyLanguage(uiCulture.value);
    await getStartupApi(api).updateInitialConfiguration({
      startupConfigurationDto: {
        ...initialConfig.value,
        UICulture: uiCulture.value
      }
    });

    emit('step-complete');
  } catch (error) {
    console.error(error);
    useSnackbar(t('setLanguageError'), 'error');
  }

  loading.value = false;
}
</script>
