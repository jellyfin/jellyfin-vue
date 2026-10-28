import type { Preview } from '@storybook/vue3';
import { lightColors } from '@jellyfin-vue/configs/uno/colors';
import { h } from 'vue';
import 'uno.css';

const themeStyle = Object.fromEntries(
  Object.entries(lightColors()).map(([color, value]) => [`--j-theme-color-${color}`, value])
);

const preview: Preview = {
  parameters: {
    controls: {
      expanded: true
    },
    docs: {
      codePanel: true
    }
  },
  decorators: [
    story => () => h('div', { style: themeStyle }, [h(story())])
  ]
};

export default preview;
