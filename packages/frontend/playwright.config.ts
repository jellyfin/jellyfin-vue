import { defineE2EConfig } from '@jellyfin-vue/configs/playwright';

export default await defineE2EConfig(port => `pnpm prod --port ${port} --strictPort --bypass-lock`, {
  globalSetup: '@jellyfin-vue/e2e/global-setup'
});
