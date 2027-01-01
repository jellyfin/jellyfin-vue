import { defineConfig } from 'eslint/config';
import { getBaseConfig, getTSVueConfig, getNodeFiles } from '@jellyfin-vue/configs/lint';
import pkg from './package.json' with { type: 'json' };

export default defineConfig([
  ...getBaseConfig(pkg.name),
  ...getTSVueConfig(false, import.meta.dirname),
  ...getNodeFiles(['*.config.ts', 'src/**/*.ts']),
  {
    name: '(@jellyfin-vue/e2e) Playwright fixtures',
    rules: {
      // A Playwright fixture's first parameter must be an object pattern, empty when it needs no other fixture
      'no-empty-pattern': 'off'
    }
  }
]);
