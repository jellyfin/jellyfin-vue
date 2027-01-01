import { resolve } from 'node:path';
import Virtual from '@rollup/plugin-virtual';
import VueDevTools from 'vite-plugin-vue-devtools';
import Vue from '@vitejs/plugin-vue';
import browserslist from 'browserslist';
import { browserslistToTargets } from 'lightningcss';
import { Vuetify3Resolver } from 'unplugin-vue-components/resolvers';
import Components from 'unplugin-vue-components/vite';
import UnoCSS from 'unocss/vite';
import VueRouter from 'vue-router/vite';
import { defineConfig } from 'vite';
import { JBundle, JMonorepo } from '@jellyfin-vue/vite-plugins';
import { genVirtualModules } from '@jellyfin-vue/i18n/vite';
import { JellyfinVueUIToolkit } from '@jellyfin-vue/ui-toolkit/resolver';
import virtualModules from './scripts/virtual-modules.ts';

export default defineConfig({
  appType: 'spa',
  base: './',
  plugins: [
    ...JBundle,
    JMonorepo(import.meta.dirname, {
      splashscreen: {
        'fetch-priority': 'high'
      }
    }),
    Virtual({
      ...(await genVirtualModules()),
      ...virtualModules
    }),
    VueRouter({
      caseSensitive: false,
      dts: resolve(import.meta.dirname, 'types/global/routes.d.ts'),
      importMode: 'sync',
      // TODO: Remove after https://github.com/vuejs/router/pull/3082 is merged
      root: import.meta.dirname,
      routeBlockLang: 'yaml',
      routesFolder: [
        {
          src: resolve(import.meta.dirname, 'src/pages')
        }
      ]
    }),
    Vue({
      template: {
        transformAssetUrls: {
          img: []
        }
      }
    }),
    /**
     * This plugin is used to autoimport Vue components.
     */
    Components({
      dirs: [resolve(import.meta.dirname, 'src/components')],
      dts: resolve(import.meta.dirname, 'types/global/components.d.ts'),
      resolvers: [
        Vuetify3Resolver(),
        JellyfinVueUIToolkit()
      ]
    }),
    UnoCSS(),
    VueDevTools()
  ],
  build: {
    /**
     * See main.ts for an explanation of this target
     */
    target: 'es2024',
    cssCodeSplit: true,
    cssMinify: 'lightningcss',
    /**
     * The minifier takes its targets from this option (by default, from `target`: es2024 is Chrome 119, which would
     * lower CSS that the supported browsers have, like `:dir()`), not from css.lightningcss.targets. The CSS is lowered
     * for the browserslist once, in the transform step (css.transformer), so the minifier must not lower it again.
     */
    cssTarget: false,
    modulePreload: {
      polyfill: false
    },
    reportCompressedSize: false,
    chunkImportMap: true,
    rolldownOptions: {
      input: {
        splashscreen: resolve(import.meta.dirname, 'src/splashscreen.ts'),
        main: resolve(import.meta.dirname, 'src/main.ts'),
        index: resolve(import.meta.dirname, 'index.html')
      },
      experimental: {
        lazyBarrel: false
      }
    }
  },
  css: {
    transformer: 'lightningcss',
    lightningcss: {
      nonStandard: {
        deepSelectorCombinator: true
      },
      targets: browserslistToTargets(browserslist(undefined, { path: import.meta.dirname }))
    }
  },
  preview: {
    port: 3000,
    strictPort: true,
    host: '0.0.0.0',
    cors: true
  },
  server: {
    host: '0.0.0.0',
    port: 3000
  },
  worker: {
    format: 'es'
  }
});
