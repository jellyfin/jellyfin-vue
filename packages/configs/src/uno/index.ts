import { defineConfig, presetWind4, transformerVariantGroup, presetIcons } from 'unocss';
import type { Theme } from 'unocss/preset-wind4';
import { lightColors, darkColors } from './colors.ts';

/**
 * The colors are CSS variables that can change at runtime.
 * See @jellyfin-vue/ui-toolkit/components/JApp.vue to see how these variables are generated
 */
const themeColors = Object.fromEntries(
  Object.keys({ ...lightColors(), ...darkColors() }).map(color => [
    color,
    `var(--j-theme-color-${color})`
  ])
);

/**
 * Points of CSS's ease-in-out timing function (cubic-bezier(0.42, 0, 0.58, 1)), sampled in 15 steps.
 * Gradients can't ease between their color stops natively yet, so scrims are approximated with these points.
 */
const easeInOutPoints = Array.from({ length: 16 }, (_, index) => {
  const t = index / 15;
  const bezier = (p1: number, p2: number) => (3 * ((1 - t) ** 2) * t * p1) + (3 * (1 - t) * (t ** 2) * p2) + (t ** 3);

  return { position: bezier(0.42, 0.58), progress: bezier(0, 1) };
});
const scrimDirections = { t: 'top', r: 'right', b: 'bottom', l: 'left' };

/**
 * Each named transition (JTransition's `name`) is defined once, as its hidden state and timing: `uno-transition-<name>`
 * sets them as CSS variables and `uno-transition-hidden` applies the hidden state, so the same definition runs with
 * Vue's <Transition> classes and with a popover's own states (JTransition's `popover`). The properties a transition
 * doesn't change keep their normal value, so they don't transition. `timing` is a key of the theme's `ease` (the
 * theme's default when omitted) or a CSS timing function.
 */
export const transitions = {
  'fade': { opacity: '0' },
  'slide-x': { opacity: '0', translate: 'calc(var(--spacing) * -4) 0', timing: 'ease' },
  'slide-x-reverse': { opacity: '0', translate: 'calc(var(--spacing) * 4) 0', timing: 'ease' },
  /**
   * Vuetify's slide-y-transition (kept by the menus that had it as VMenus), with the theme's default easing: the same
   * curve as Vuetify's standard easing.
   */
  'slide-y': { opacity: '0', translate: '0 calc(var(--spacing) * -4)' },
  'slide-y-reverse': { opacity: '0', translate: '0 calc(var(--spacing) * 4)', timing: 'ease' },
  'rotated-zoom': { scale: '0', rotate: '45deg' },
  /**
   * JMenu sets --j-menu-scale, --j-menu-translate and the transform-origin so the menu grows out of its activator (see
   * its getTransitionStart); until they're measured it only fades in, since a menu scaled to 0 in one axis is scrolled
   * wrongly when it gets the focus.
   */
  'menu': { opacity: '0', translate: 'var(--j-menu-translate, 0)', scale: 'var(--j-menu-scale, none)', timing: 'out' }
} satisfies Record<string, { opacity?: string; translate?: string; scale?: string; rotate?: string; timing?: string }>;

/** A transition's hidden state and timing, as the CSS variables `uno-transition-hidden` (and JMenu) read */
function transitionVariables(name: keyof typeof transitions, theme: Theme): Record<string, string | undefined> {
  const { opacity = '1', translate = 'none', scale = 'none', rotate = 'none', timing } = transitions[name] as { opacity?: string; translate?: string; scale?: string; rotate?: string; timing?: string };
  const ease = theme.ease;

  return {
    '--j-transition-opacity': opacity,
    '--j-transition-translate': translate,
    '--j-transition-scale': scale,
    '--j-transition-rotate': rotate,
    '--j-transition-timing': (timing && ease?.[timing]) ?? timing ?? theme.default?.transition?.timingFunction
  };
}

const hiddenState = {
  opacity: 'var(--j-transition-opacity)',
  translate: 'var(--j-transition-translate)',
  scale: 'var(--j-transition-scale)',
  rotate: 'var(--j-transition-rotate)'
};

export const defaultConfig = defineConfig<Theme>({
  /**
   * JTransition builds the class of its transition at runtime, from the name: every one is generated
   */
  safelist: Object.keys(transitions).map(name => `!uno-transition-${name}`),
  preflights: [
    {
      /**
       * Not inherited: only the element that sets it (the pages, in RouteTransition) takes the longer duration; the
       * transitions inside it keep the default one.
       */
      getCSS: () => '@property --j-transition-duration { syntax: "*"; inherits: false; }'
    },
    {
      /**
       * A menu's last position options (JMenu): without its margin from the viewport edges, when it fits nowhere with it
       */
      getCSS: () => '@position-try --j-no-margin { margin: 0; max-block-size: 100%; }'
    }
  ],
  content: {
    pipeline: {
      include: [
        /\.(vue|ts|html)($|\?)/
      ]
    }
  },
  presets: [
    presetWind4({
      prefix: 'uno-',
      variablePrefix: 'j-util-',
      preflights: {
        reset: true
      }
    }),
    presetIcons({
      mode: 'mask',
      warn: true,
      scale: 1.5
    })
  ],
  transformers: [
    transformerVariantGroup()
  ],
  rules: [
    [
      /^transition-(.+)$/,
      ([, name], { theme }) => {
        if (!name || !Object.hasOwn(transitions, name)) {
          return;
        }

        return {
          ...transitionVariables(name as keyof typeof transitions, theme),
          /**
           * display and overlay only transition on popovers (with transition-behavior: allow-discrete)
           */
          'transition-property': 'opacity, translate, scale, rotate, display, overlay',
          'transition-duration': `var(--j-transition-duration, ${theme.default?.transition?.duration})`,
          'transition-timing-function': 'var(--j-transition-timing)'
        };
      },
      { prefix: 'uno-' }
    ],
    ['uno-transition-hidden', hiddenState],
    ['uno-duration-default', { 'transition-duration': 'var(--j-theme-transition-duration-short)' }],
    [
      /^bg-scrim-to-([trbl])-([^/]+)(?:\/(\d+))?$/,
      ([, direction, color, opacity = '100']) => {
        /**
         * Scrim: a theme color that fades to transparent towards the given side with an ease-in-out curve,
         * which avoids the visible edge of a linear fade. Like the theme backgrounds, it also sets
         * the text color with the best contrast against the color.
         *
         * For example, uno-bg-scrim-to-b-background/75 starts with the background color at 75% opacity
         * on the top and fades out towards the bottom.
         */
        if (!direction || !color || !Object.hasOwn(themeColors, color)) {
          return;
        }

        const stops = easeInOutPoints.map(({ position, progress }) => {
          const alpha = Math.round(Number(opacity) * (1 - progress) * 10) / 1000;

          return `rgb(from var(--j-theme-color-${color}) r g b / ${alpha}) ${Math.round(position * 1000) / 10}%`;
        });

        return {
          'background-image': `linear-gradient(to ${scrimDirections[direction as keyof typeof scrimDirections]}, ${stops.join(', ')})`,
          'color': `contrast-color(var(--j-theme-color-${color}))`
        };
      },
      { prefix: 'uno-' }
    ]
  ],
  shortcuts: [
    [
      /^bg-([^/]+)(?:\/.+)?$/,
      ([utility, color]) => {
        /**
         * Theme backgrounds also set the text color with the best contrast against them.
         * If not included in the theme colors, return undefined so the original class prevails.
         *
         * Since the shortcut has a prefix, the matched utility doesn't include it, so it's resolved
         * by the preset's rule (opacity modifiers included) instead of by this shortcut again.
         */
        if (color && Object.hasOwn(themeColors, color)) {
          return [utility, { color: `contrast-color(var(--j-theme-color-${color}))` }];
        }
      },
      { prefix: 'uno-', layer: 'shortcuts' }
    ]
  ],
  theme: {
    default: {
      transition: {
        duration: 'var(--j-theme-transition-duration-short)'
      }
    }
  },
  /**
   * Only the theme colors (and CSS keywords) are available, so every color utility
   * depends on the variables that can change at runtime.
   */
  extendTheme: (theme) => {
    theme.colors = {
      transparent: 'transparent',
      current: 'currentColor',
      inherit: 'inherit',
      ...themeColors
    };
  }
});
