/**
 * Content placed next to an anchor using CSS anchor positioning (JAnchorContent).
 *
 * By default, the content is floating: it's rendered in the top layer, so no ancestor of the anchor can clip it,
 * constrain it or paint over it. That's what tooltips and menus need. Content that is part of the anchor
 * (like a badge) must use `inPlace` instead.
 */
export interface JAnchorContentProps {
  /**
   * The anchor: a CSS `anchor-name` (like JAnchor's, or one placed by another component), or `auto` for the popover's
   * implicit anchor (its invoker: a button whose `commandfor` is the content's `id`, or the `source` it's shown with).
   */
  anchor: string;
  /**
   * Preferred side of the anchor where the content is placed. The real position might differ,
   * since the content flips to the opposite side automatically if it doesn't fit.
   */
  position?: 'top' | 'bottom' | 'left' | 'right';
  /**
   * How the content is aligned with its anchor along that side: centred on it, or starting at its start edge (like
   * Vuetify's menus), flipping to its end edge when it doesn't fit (flip-inline).
   *
   * @default 'center'
   */
  align?: 'center' | 'start';
  /**
   * Whether the content is displayed. Like the native `open` attribute, it's false when omitted
   */
  open?: boolean;
  /**
   * Gap (in px) between the anchor and the content. It's also kept as the minimum
   * distance to the edges of the available area.
   */
  offset?: number;
  /**
   * Renders the content in place, next to the anchor, instead of in the top layer.
   *
   * Use it for content that belongs to the anchor, like badges or status indicators, so it behaves like
   * any other part of it: it scrolls, fades and transforms along with the anchor, it's clipped by the same
   * containers and it stays below other overlays (like menus or dialogs).
   *
   * The content is positioned (and clipped) inside the anchor's closest positioned ancestor, so make sure there's
   * one with enough room for it. Floating content (like tooltips or menus) mustn't use it: any ancestor with overflow,
   * transforms or containment would clip it or leave it without room to be placed where it should.
   *
   * It has no z-index of its own, so positioned siblings with one (like JOverlay's 50) are painted over it.
   * Pass a z-index class if it must stay on top of them, keeping it below the app bar's (1006).
   *
   * @default false
   */
  inPlace?: boolean;
  /**
   * Popover behaviour of floating content (ignored with `inPlace`):
   * - `manual`: it's only shown and hidden through `open` (or, when `invoked`, its invoker or the popover methods).
   * - `auto`: the browser also hides it by itself (a click outside it, Esc, or another `auto` popover being shown),
   *   without changing `open`: listen to the content's `toggle` event to keep `open` in sync.
   *
   * @default 'manual'
   */
  popover?: 'auto' | 'manual';
  /**
   * Floating content shown and hidden by the browser, like any popover, instead of through `open` (ignored then):
   * by an invoker (a button whose `commandfor` is the content's `id`, with `command="toggle-popover"`) or by calling
   * `showPopover()`/`hidePopover()` on the `content` element JAnchorContent exposes. Listen to the content's `toggle`
   * event to know whether it's open.
   *
   * @default false
   */
  invoked?: boolean;
}

/**
 * Places some content (the `content` slot) next to an anchor (the default slot) using CSS anchor positioning.
 */
export type JAnchorProps = Omit<JAnchorContentProps, 'anchor'>;

declare module 'vue' {
  interface HTMLAttributes {
    /**
     * Not included in Vue's typings yet
     */
    popover?: 'auto' | 'hint' | 'manual' | '';
    /**
     * Not included in Vue's typings yet: fired at a popover (or dialog) when an invoker (commandfor) invokes it
     */
    onCommand?: (payload: CommandEvent) => void;
  }
}
