<template>
  <!--
    Invoker path: the button is the menu's implicit anchor, so it keeps its own anchor-name (like its tooltip's).
    Programmatic path only: an activator that isn't a button gets an explicit anchor-name.
  -->
  <JSlot v-bind="{ ...$attrs, ...activatorProps }">
    <slot />
  </JSlot>
  <!--
    Programmatic path only: the explicit anchor at `point`, the size of the pointer's contact. It only anchors: it lets the next click at the same spot through.

    Engine deviation: WebKit 27.2 (Playwright's build 2413; no WebKit bug is filed, related: https://bugs.webkit.org/show_bug.cgi?id=289743, comment 4).
    - Spec: css-anchor-position-1, "position-visibility": an anchor is clipped by an intervening box when it has no
      intersection with the clip, and a zero-area anchor inside the clip isn't clipped.
    - Observed: WebKit takes a zero-area anchor inside a clipping box (the card's `contain: strict`, the queue's
      scroller) as clipped and force-hides the menu: it isn't painted and takes no clicks. Chromium 161 and Firefox 162
      paint it.
    - Workaround: the point has the size of the pointer's contact, never 0 (the `point` prop).
    - Removal: when WebKit paints the menu of a zero-area anchor inside a clip. The e2e canary test "WebKit hides a
      popover anchored to a zero-area anchor inside a clipping box" turns red then.
  -->
  <span
    v-if="point"
    ref="pointRef"
    class="uno-absolute uno-pointer-events-none"
    :style="{ 'anchor-name': pointName, 'left': `${pointOffset?.x ?? 0}px`, 'top': `${pointOffset?.y ?? 0}px`, 'width': `${point.width}px`, 'height': `${point.height}px` }" />
  <!--
    The menu is moved to the end of body: away from its activator's ancestors in the document, their listeners and
    default actions (a track row's double click, a sortable queue, a clickable list item, a link) never see its events,
    and it doesn't inherit their styles. The anchors are still found (the top layer comes after them).

    Engine deviation: Firefox 159 to 162 (https://bugzilla.mozilla.org/show_bug.cgi?id=1993692), accepted by the owner.
    - Spec: css-anchor-position-1, "Determining the Anchor": the anchor box's position includes transforms.
    - Observed: Firefox ignores the transforms of the anchor's ancestors (like the translate JVirtual places its items
      with): the menu of a card in a virtual grid opens where the card would be without its translate, away from its
      button or the pointer, usually off screen. Chromium 161 and WebKit 27.2 place it at the anchor.
    - Workaround: none (its signal would be the anchor's getBoundingClientRect() against the laid-out menu's).
    - Removal: delete this note when Firefox fixes bug 1993692. The e2e canary test "Firefox places a popover where its
      button would be without the translate of its ancestor" turns red then, and the Firefox markers of the tests of
      the cards' menus become unnecessary.
  -->
  <Teleport to="body">
    <JAnchorContent
      :id
      ref="anchor"
      :anchor="menuAnchor"
      :position
      :popover="persistent ? 'manual' : 'auto'"
      align="start"
      :class="contentClass"
      :style="contentStyle"
      :transition-props="{ name: transition }"
      :dir="isRtl ? 'rtl' : 'ltr'"
      invoked
      @beforetoggle="onBeforeToggle"
      @toggle="onToggle"
      @command="onCommand"
      @click="onContentClick">
      <slot
        v-if="isContentRendered || open"
        name="content" />
    </JAnchorContent>
  </Teleport>
</template>

<script lang="ts">
import { computed, inject, nextTick, onMounted, provide, shallowRef, useId, useTemplateRef, watch, type InjectionKey } from 'vue';

const parentMenuKey: InjectionKey<{ closeChain: () => void }> = Symbol('JMenu');

/**
 * A ResizeObserver's first observation of an element comes after its layout and before its paint, in the first frame
 * it's rendered in: each opening menu starts its opening animation there
 */
const openings = new WeakMap<Element, () => void>();
const openingObserver = new ResizeObserver((entries) => {
  for (const { target } of entries) {
    openingObserver.unobserve(target);
    openings.get(target)?.();
    openings.delete(target);
  }
});
</script>

<script setup lang="ts">
import { useEventListener } from '@vueuse/core';
import { useRtl } from 'vuetify';
import JAnchorContent from './JAnchor/JAnchorContent.vue';
import JSlot from './JSlot.vue';
import type { JTransitionProps } from './JTransition.vue';
import { isSlow, prefersNoMotion } from '#/store/index.ts';
import type { JAnchorContentProps } from '#/types.d.ts';

/**
 * A menu (the `content` slot) opened by its activator (the default slot): a native popover in the top layer, placed
 * next to it with JAnchorContent, with as little JavaScript as possible. Two paths:
 * - Invoker path (the default): the activator is a button, the menu's invoker (`commandfor` +
 *   `command="toggle-popover"`). Toggling, light dismiss and Esc (unless `persistent`), one open menu at a time, the
 *   placement next to the invoker and the return of the focus to it are native.
 * - Programmatic path (minimal, kept so JMenu can replace any menu): `v-model` opens and closes it, for an activator
 *   that isn't a button (`programmatic`) and at a `point` (like ItemMenu's right click). The code only this path needs
 *   says so.
 *
 * JavaScript covers what has no standard: closing the menu when a scroll moves its anchor, when the route changes and
 * when an entry is activated (`closeOnContentClick`), the focus cases the browser misses, the arrow keys on the button,
 * and the engine deviations noted below.
 *
 * Put `autofocus` on the first entry (or on a list that moves the focus to its first entry, like Vuetify's VList). A
 * menu opened from another menu's content stays open with it (popover ancestry); `closeChain()` closes the whole chain,
 * e.g. before an entry opens a dialog.
 */
/**
 * JMenu renders several elements: its attributes go to its activator, so it can be wrapped like the activator itself
 * (e.g. by JTooltip, whose anchor-name and pointer listeners must reach the button)
 */
defineOptions({ inheritAttrs: false });

const { position = 'bottom', point, programmatic, closeOnContentClick = true, persistent, disabled, transition = 'menu' } = defineProps<
  Pick<JAnchorContentProps, 'position'> & {
    /**
     * Programmatic path: the point to open the menu at (viewport coordinates, the size of the pointer's contact and
     * pressed buttons), instead of next to the activator. The size is never 0: the menu opens from the anchor's size, and
     * focusing into a menu scaled to 0 makes Chromium and WebKit scroll it (see the comment of focusIn).
     */
    point?: { x: number; y: number; width: number; height: number; buttons: number };
    /** Programmatic path: the activator isn't a button, so the menu is opened with `v-model` and anchored to it explicitly */
    programmatic?: boolean;
    closeOnContentClick?: boolean;
    /**
     * Only the activator and `v-model` close it: no light dismiss, Esc, route change or scroll
     */
    persistent?: boolean;
    disabled?: boolean;
    transition?: JTransitionProps['name'];
  }>();
const transitionOrigin = { top: 'uno-origin-bottom', bottom: 'uno-origin-top', left: 'uno-origin-right', right: 'uno-origin-left' };
const animatesFromActivator = computed(() => transition === 'menu' && !prefersNoMotion.value && !isSlow.value);
/**
 * The menu opens on the side of its anchor with the most room (position-try-order) and is never taller than that side:
 * a longer one scrolls, so every entry can be reached. A persistent menu stays open when a dialog opens, but Vuetify's
 * dialogs aren't in the top layer, so the menu would cover them: it's hidden (and takes no clicks) while one is open.
 *
 * Engine deviation: Chromium 161 and Chrome 157 (no Chromium bug is filed yet).
 * - Spec: css-anchor-position-1, "Determining the Anchor": a popover's anchor is its invoker, wherever the page has
 *   moved.
 * - Observed: when Vuetify's dialog scroll lock makes `<html>` `position: fixed` and back, a popover whose anchor is in
 *   a fixed or absolute ancestor (the app bar) loses its anchor for good and stays at the window's top left corner,
 *   until its box is built again. Chromium's anchor map skips an out-of-flow anchor that doesn't come before the
 *   positioned box in layout order, which `<html>`'s change leaves it after. Firefox 162 and WebKit 27.2 keep it.
 * - Workaround (the standard signal: the dialog's `aria-modal`, which is there before the lock and until after it): the
 *   menu is `display: none`, not only invisible, while a modal dialog is open, so its box is built again after the lock.
 * - Removal: when Chromium keeps the anchor across the lock, use `invisible` again. The e2e canary test "Chromium
 *   leaves a popover at the window's top left corner once <html> has been fixed and static again" turns red then.
 */
const contentClass = computed(() => [
  `uno-rounded uno-shadow-lg uno-bg-transparent ${transitionOrigin[position]}`,
  'uno-w-max uno-overflow-auto uno-[position-try-order:most-block-size]',
  persistent && '[body:has([aria-modal=true])_&]:uno-hidden'
]);
/**
 * Like Vuetify's menus (12 px viewportMargin), the menu keeps three steps of the theme's spacing from the viewport
 * edges it grows towards (the far sides of its area), and its height is limited to what's left of its side. The
 * position options flip those sides with it; the last ones drop the margin when it fits nowhere with it (--j-no-margin).
 * Its width is its content's (`max-content`), never more than the viewport leaves: a menu that doesn't fit where it
 * starts overflows its area, so it flips to end at its activator instead of shrinking and cutting its entries; only one
 * that fits nowhere cuts them.
 */
const viewportMargin = 'calc(var(--spacing) * 3)';
const farSides = {
  top: ['margin-block-start', 'margin-inline-end'],
  bottom: ['margin-block-end', 'margin-inline-end'],
  left: ['margin-inline-start', 'margin-block-end'],
  right: ['margin-inline-end', 'margin-block-end']
};
const contentStyle = computed(() => ({
  ...Object.fromEntries(farSides[position].map(side => [side, viewportMargin])),
  'max-block-size': `calc(100% - ${viewportMargin})`,
  'max-inline-size': `calc(100vi - ${viewportMargin})`,
  'position-try-fallbacks': 'flip-block, flip-inline, flip-block flip-inline, --j-no-margin, flip-block --j-no-margin'
}));
/**
 * Moved to the end of body, the menu takes the UI's direction itself (`dir`), so its content and its placement
 * (JAnchorContent's self- values) mirror in a right-to-left language.
 */
const { isRtl } = useRtl();

type MenuSide = NonNullable<typeof position>;

interface MenuPlacement {
  side: MenuSide;
  alignedStart: boolean;
}

/** Where the open menu is */
function getPlacement(anchor: DOMRect, box: DOMRect): MenuPlacement {
  let side: MenuSide = position;

  if (box.top >= anchor.bottom - 1) {
    side = 'bottom';
  } else if (box.bottom <= anchor.top + 1) {
    side = 'top';
  } else if (box.left >= anchor.right - 1) {
    side = 'right';
  } else if (box.right <= anchor.left + 1) {
    side = 'left';
  }

  const alignedStart = side === 'top' || side === 'bottom'
    ? Math.abs(box.left - anchor.left) <= Math.abs(box.right - anchor.right)
    : Math.abs(box.top - anchor.top) <= Math.abs(box.bottom - anchor.bottom);

  return { side, alignedStart };
}

/** Where the menu meets its anchor */
function getMeeting(anchor: DOMRect, box: DOMRect, { side, alignedStart }: MenuPlacement): { origin: [number, number]; target: [number, number] } {
  if (side === 'top' || side === 'bottom') {
    return {
      origin: [alignedStart ? 0 : box.width, side === 'bottom' ? 0 : box.height],
      target: [alignedStart ? anchor.left : anchor.right, side === 'bottom' ? anchor.bottom : anchor.top]
    };
  }

  return {
    origin: [side === 'right' ? 0 : box.width, alignedStart ? 0 : box.height],
    target: [side === 'right' ? anchor.right : anchor.left, alignedStart ? anchor.top : anchor.bottom]
  };
}

const transitionStartProperties = ['transform-origin', '--j-menu-scale', '--j-menu-translate'] as const;

type TransitionStart = Record<(typeof transitionStartProperties)[number], string>;

/**
 * The `menu` transition starts from the activator, like Vuetify's VDialogTransition: scaled to the activator's size (a
 * share of the menu's, at most 1) from the menu's corner that meets it, moved onto the activator's corner. Measured on
 * the menu's layout box (offset*), which its transform doesn't change.
 */
function getTransitionStart(content: HTMLElement): TransitionStart | undefined {
  const activator = anchorElement();

  if (!activator) {
    return;
  }

  const anchor = activator.getBoundingClientRect();
  const box = new DOMRect(content.offsetLeft, content.offsetTop, content.offsetWidth, content.offsetHeight);
  const { origin, target } = getMeeting(anchor, box, getPlacement(anchor, box));
  const max = Math.max(1, anchor.width / box.width, anchor.height / box.height);

  return {
    'transform-origin': `${origin[0]}px ${origin[1]}px`,
    '--j-menu-scale': `${(anchor.width / box.width / max) || 0} ${(anchor.height / box.height / max) || 0}`,
    '--j-menu-translate': `${target[0] - (box.left + origin[0])}px ${target[1] - (box.top + origin[1])}px`
  };
}

/** Gives the start state to the transition (measured now unless it's given) */
function setTransitionStart(content: HTMLElement, start = getTransitionStart(content)): void {
  const properties = Object.entries(start ?? {});

  for (const [property, value] of properties) {
    content.style.setProperty(property, value);
  }
}

/**
 * Removes the start state measured for the last opening or closing, as the menu opens: until its opening animation
 * measures a new one (onLaidOut), the transition from @starting-style starts from the menu's own place, not from where
 * its last activator was (an entry moved out of the viewport scrolls the page when focused, and that scroll closes the
 * menu).
 */
function clearTransitionStart(content: HTMLElement): void {
  for (const property of transitionStartProperties) {
    content.style.removeProperty(property);
  }
}

const toMs = (time: string) => (time.endsWith('ms') ? Number(time.slice(0, -2)) : Number(time.slice(0, -1)) * 1000);

/**
 * Once the menu is open and laid out (before it's painted), it's animated from its activator with the `menu`
 * transition's hidden opacity, duration and timing, like Vuetify, with the Web Animations API: the start state is only
 * known once the menu is open and laid out, after @starting-style has been resolved. It replaces the transition the
 * popover started from @starting-style (which stays for menus that don't animate from their activator), so two
 * animations don't run on the same properties. Reads come before writes (no forced layout); explicit keyframes on the
 * element's only animation of these properties run on Chromium's compositor, and cancelling it once finished lets the
 * closing transition run there too.
 */
function animateFromActivator(content: HTMLElement): void {
  const start = content.matches(':popover-open') ? getTransitionStart(content) : undefined;

  if (!start) {
    return;
  }

  const style = getComputedStyle(content);
  const [duration = '0s'] = style.transitionDuration.split(',');
  const opacity = style.getPropertyValue('--j-transition-opacity').trim();
  const easing = style.getPropertyValue('--j-transition-timing').trim();
  const transitions = content.getAnimations().filter(animation => animation instanceof CSSTransition);

  for (const transition of transitions) {
    transition.cancel();
  }

  /**
   * Engine deviation: WebKit 27.2 (https://bugs.webkit.org/show_bug.cgi?id=301461).
   * - Spec: css-transitions-1 starts a transition when a property's computed value changes between two style change
   *   events; an animation that ends isn't one.
   * - Observed: when the opening animation of a popover placed with position-try-fallbacks ends, WebKit with
   *   accelerated compositing (like Safari) starts opacity, scale and translate transitions from the value the
   *   animation had about a frame after it started, and paints them: the menu shrinks and fades again at the end of its
   *   opening. The bug also makes the later openings of the popover run no transition at all (measured on a minimal
   *   page; not seen in the app).
   * - Workaround (standard CSS, no engine detection): while the menu is open, only display and overlay transition (an
   *   important inline value, since the transition's class is important), so none of those can start; the menu gets its
   *   transitions back before it closes (onBeforeToggle). Chromium still runs the opening and the closing on the
   *   compositor.
   * - Removal: when WebKit fixes bug 301461, delete this and the removal in onBeforeToggle. The e2e canary test "WebKit
   *   restarts the opacity, scale and translate transitions of a popover placed with position-try-fallbacks as its
   *   opening animation ends" turns red then.
   */
  content.style.setProperty('transition-property', 'display, overlay', 'important');
  setTransitionStart(content, start);

  const animation = content.animate([
    { opacity, translate: start['--j-menu-translate'], scale: start['--j-menu-scale'] },
    { opacity: 1, translate: '0px 0px', scale: '1 1' }
  ], { duration: toMs(duration.trim()), easing });

  animation.addEventListener('finish', () => animation.cancel(), { once: true });
}

/** Once the menu is laid out after it opens: where its anchor is then, and its opening animation */
function onLaidOut(content: HTMLElement): void {
  const box = anchorElement()?.getBoundingClientRect();

  openedAt.value = box && { box, scrollX: window.scrollX, scrollY: window.scrollY };

  if (animatesFromActivator.value) {
    animateFromActivator(content);
  }
}

/** Both paths: renders the content before the menu opens, and measures it once it's laid out */
function onBeforeToggle(e: ToggleEvent): void {
  if (e.newState === 'open') {
    renderContent();
    openedAt.value = undefined;
  }

  const content = anchorRef.value?.content;

  if (!content) {
    return;
  }

  if (e.newState === 'open') {
    focusBefore.value = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    openings.set(content, () => onLaidOut(content));
    openingObserver.observe(content);
    clearTransitionStart(content);
  } else {
    focusWasInside.value = content.contains(document.activeElement);
    openings.delete(content);
    openingObserver.unobserve(content);

    if (animatesFromActivator.value) {
      setTransitionStart(content);
    }

    /*
     * WebKit 27.2's deviation (see animateFromActivator): the menu gets its transitions back for closing, after the
     * reads above (a style change first would force a layout)
     */
    content.style.removeProperty('transition-property');

    /**
     * Engine deviation: Firefox 162 (https://bugzilla.mozilla.org/show_bug.cgi?id=2096798, fixed in Firefox 163).
     * - Spec: Core-AAM maps aria-expanded="false" to an expandable object without the expanded state, and user agents
     *   must notify assistive technologies of its change.
     * - Observed: when a popover leaves the accessibility tree, Firefox queues an expanded change for its invokers with
     *   the state they have then. aria-expanded still says "true" (the toggle event, which `open` follows, comes in a
     *   later task), and when it turns "false" before Firefox sends its queued events, the two changes cancel out: the
     *   button stays expanded for assistive technologies after the menu closed. Chromium 158 and WebKit 27.2 don't.
     * - Workaround (the standard signal: beforetoggle, fired before the popover hides): aria-expanded turns "false" on
     *   the menu's buttons at once, so Firefox's queued change already says collapsed.
     * - Removal: once every supported Firefox has the fix of bug 2096798 (Firefox 163), delete this; its e2e canary
     *   (firefox-2096798.spec.ts: 'Firefox keeps a menu button expanded when its popover closes in the task that sets
     *   aria-expanded to false') turns red once the fix ships.
     */
    for (const button of document.querySelectorAll(`[commandfor="${CSS.escape(id)}"]`)) {
      button.setAttribute('aria-expanded', 'false');
    }
  }
}

/**
 * Whether the menu is open. It always follows the browser (the content's toggle event). Setting it is the
 * programmatic path.
 */
const open = defineModel<boolean>({ default: false });

const id = useId();
/** Programmatic path only: the names of the explicit anchors */
const activatorName = `--${id}`;
const pointName = `--${id}-point`;
const anchorRef = useTemplateRef('anchor');
const pointRef = useTemplateRef('pointRef');
/** Programmatic path only: the point's offset from the anchor's containing block */
const pointOffset = shallowRef<{ x: number; y: number }>();
const invoker = shallowRef<Element>();
const anchorElement = () => (point ? pointRef : invoker).value;
const openedAt = shallowRef<{ box: DOMRect; scrollX: number; scrollY: number }>();

const menuAnchor = computed(() => {
  if (point) {
    return pointName;
  }

  return programmatic ? activatorName : 'auto';
});

const isContentRendered = shallowRef(false);
const renderContent = () => {
  isContentRendered.value = true;
};

/**
 * Invoker path: the standard invoker attributes, plus aria-haspopup by hand: HTML doesn't map it for invokers, and
 * assistive technologies only announce a button that opens a menu with it. Programmatic path only: the whole mapping by
 * hand (an activator that isn't a button can't be an invoker) and its explicit anchor-name.
 */
const activatorProps = computed(() => {
  if (programmatic) {
    return { 'aria-haspopup': 'menu', 'aria-expanded': String(open.value), 'aria-controls': id, 'style': { 'anchor-name': activatorName } };
  }

  if (disabled) {
    return { 'aria-haspopup': 'menu' };
  }

  /**
   * Engine deviation: Firefox 162 (no Mozilla bug is filed yet: bug 1975768, in Firefox 143, only added the accessible
   * relation).
   * - Spec: HTML-AAM maps a popover's invoker (a button with commandfor or popovertarget) to an expanded state that
   *   follows the popover.
   * - Observed: Firefox maps popovertarget invokers but not commandfor ones: the menu buttons expose has-popup, but
   *   never expandable nor expanded. Chromium 158 and WebKit 27.2 map them.
   * - Workaround (the standard signal: the popover's toggle event, which `open` follows): aria-expanded on the button,
   *   the same state the other engines map.
   * - Removal: delete aria-expanded here when Firefox maps the expanded state of commandfor invokers; its e2e canary
   *   (firefox-commandfor-expanded.spec.ts: 'Firefox maps no expanded state for a button that opens a popover through
   *   commandfor') turns red once Firefox maps it.
   */
  return {
    'commandfor': id,
    'command': 'toggle-popover',
    'aria-haspopup': 'menu',
    'aria-expanded': String(open.value),
    'onKeydown': onActivatorKeydown
  };
});
// Vue warns about a missing injection unless a default is given: undefined is the default here
// eslint-disable-next-line unicorn/no-useless-undefined
const parentMenu = inject(parentMenuKey, undefined);

/**
 * Closes this menu and the menus it's open in: hiding the outermost one hides the popovers open in it (popover
 * ancestry), so the chain is found through the components, not by tracking open menus.
 */
function closeChain(): void {
  if (parentMenu) {
    parentMenu.closeChain();
  } else if (anchorRef.value?.content?.matches(':popover-open')) {
    anchorRef.value.content.hidePopover();
  }
}

provide(parentMenuKey, { closeChain });
defineExpose({ closeChain });

/** Moves the focus into the menu when it opens and gives it back when it closes */
function onToggle(e: ToggleEvent): void {
  open.value = e.newState === 'open';

  const content = anchorRef.value?.content;

  if (e.newState === 'open' && content) {
    focusIn(content);
  } else if (focusWasInside.value) {
    focusWasInside.value = false;
    restoreFocus();
  }

  arrowEntry.value = undefined;
}

/**
 * Both paths: follows the browser when an element enters or leaves fullscreen, which hides the open menu (an auto
 * popover) without the toggle event in WebKit: the menu closes and the focus goes back like it does on the toggle.
 *
 * Engine deviation: WebKit 27.2 (build 2413) (https://bugs.webkit.org/show_bug.cgi?id=336529, https://github.com/whatwg/html/issues/13360).
 * - Spec: the HTML standard's "hide all popovers until" (run when an element enters fullscreen) hides each popover by
 *   the hide popover algorithm, which fires beforetoggle and toggle (closed).
 * - Observed: WebKit hides the open popover but fires neither event, so `open`, the button's aria-expanded and the
 *   listeners that only run while the menu is open stay as if it were open. Chromium 158 and Firefox 159 fire them. No
 *   engine returns the focus: measured on a minimal page with Playwright's Chromium 161, Chrome 157, Firefox 162 and
 *   WebKit 27.2, the focus that was on the open menu's entry is on the body afterwards; the toggle event's handler
 *   gives it back in the engines that fire it.
 * - Workaround (the standard signal: fullscreenchange, with the popover no longer `:popover-open` while `open` says it
 *   is): the same as the toggle event does, so the focus is back on the menu's button in every engine.
 * - Removal: when WebKit fires beforetoggle and toggle there, delete this. The e2e canary test "WebKit hides an open
 *   popover without firing beforetoggle when an element enters fullscreen" turns red then.
 */
useEventListener(() => (open.value ? document : undefined), 'fullscreenchange', () => {
  if (anchorRef.value?.content?.matches(':popover-open')) {
    return;
  }

  open.value = false;
  focusWasInside.value = false;
  arrowEntry.value = undefined;
  restoreFocus();
});

const focusBefore = shallowRef<HTMLElement>();
const focusWasInside = shallowRef(false);

/**
 * Gives the focus back to the menu's button (at a point or with a non-button activator: the element that had it before)
 * when the menu closed with the focus inside and the browser didn't: it's left on the page's body or in the hidden
 * menu, like after a menu closed from inside another one, or hidden by entering fullscreen. A focus that went
 * elsewhere (a click on another control) stays there. Without scrolling, like the browser's own return of the focus
 * when a popover hides.
 */
function restoreFocus(): void {
  const content = anchorRef.value?.content;
  const active = document.activeElement;

  if (active && active !== document.body && !content?.contains(active)) {
    return;
  }

  const button = point || programmatic ? focusBefore.value : invoker.value ?? focusBefore.value;

  if (button instanceof HTMLElement && button.isConnected) {
    button.focus({ preventScroll: true });
  }
}

/**
 * Like WAI-ARIA's menus, every opening moves the focus to the first entry (the last one for ArrowUp): the browser does
 * it when the content is rendered before it opens (`autofocus`), this does it otherwise. Whether the entry shows a
 * focus ring is the browser's focus-visible heuristic. It doesn't scroll the page: scrolling the anchor away would
 * close the menu. The browser's own focusing scrolls the entry into view inside the menu in every engine, so the
 * opening never scales the menu to 0: Chromium and WebKit scroll such a height-capped menu wrongly (the spec leaves
 * that case undefined).
 */
function focusIn(content: HTMLElement): void {
  if (arrowEntry.value || !content.contains(document.activeElement)) {
    focusEntry(content, arrowEntry.value ?? 'first');
  }
}

const arrowEntry = shallowRef<'first' | 'last'>();

/**
 * Moves the focus into the open menu, without scrolling (see focusIn): to its first entry, where its `autofocus` puts
 * it (like the browser does when the menu opens), or to its last one, through the End key of the list it's in
 * (WAI-ARIA's listbox and menu)
 */
function focusEntry(content: HTMLElement, entry: 'first' | 'last'): void {
  content.querySelector<HTMLElement>('[autofocus]')?.focus({ preventScroll: true });

  if (entry === 'last') {
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
  }
}

/**
 * Invoker path: like WAI-ARIA's menu button (and Vuetify's menus), ArrowDown and ArrowUp on the button open the menu
 * with the focus on its first or last entry, or move the focus into it when it's open, instead of scrolling the page.
 * Only if nothing around the button handled them on the way up (a list moves to its next entry with them, like the
 * queue's).
 */
function onActivatorKeydown(e: KeyboardEvent): void {
  const button = e.currentTarget;

  if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || !(button instanceof HTMLElement)) {
    return;
  }

  addEventListener('keydown', (event) => {
    const content = anchorRef.value?.content;

    if (event !== e || e.defaultPrevented || !content) {
      return;
    }

    // eslint-disable-next-line unicorn/no-late-event-control -- the same dispatch: the window's listener, on the way up
    e.preventDefault();

    const entry = e.key === 'ArrowDown' ? 'first' : 'last';

    if (content.matches(':popover-open')) {
      focusEntry(content, entry);
    } else {
      invoker.value = button;
      arrowEntry.value = entry;
      content.showPopover({ source: button });
    }
  }, { once: true });
}

/** Invoker path: remembers the invoker, for closing the menu when a scroll moves it */
function onCommand(e: CommandEvent): void {
  invoker.value = e.source ?? undefined;
}

/** Both paths, no standard for it: closes the menu when one of its entries is activated */
function onContentClick(): void {
  if (closeOnContentClick) {
    open.value = false;
  }
}

/**
 * Programmatic path only: the point (or the invoker) is the menu's source: a menu opened at a point in another menu's
 * content is open in it (popover ancestry) instead of closing it, and a menu with an invoker that `v-model` opens is
 * still placed next to it (its implicit anchor).
 */
const source = () => {
  const element = pointRef.value ?? invoker.value;

  return element instanceof HTMLElement ? { source: element } : undefined;
};

/**
 * Programmatic path only: shows the menu once the press of the event that opened it is over. That press's release
 * would light dismiss it otherwise (a contextmenu event comes during the press, with its buttons). An invoker opens
 * the menu on click, once the press is over.
 */
function showAfterPress(content: HTMLElement): void {
  const controller = new AbortController();
  const show = () => {
    controller.abort();
    /**
     * After the release's light dismiss, which runs once its listeners are done
     */
    setTimeout(() => {
      if (open.value && !content.matches(':popover-open')) {
        content.showPopover(source());
      }
    }, 0);
  };

  for (const type of ['pointerup', 'pointercancel']) {
    addEventListener(type, show, { capture: true, once: true, signal: controller.signal });
  }
}

/**
 * `v-model` shows and hides the popover, as an invoker would (after rendering, so that the point's anchor exists):
 * JMenu's own closes of both paths go through it, and the programmatic path opens it this way, at the point or next to
 * its activator (the invoker, found by its `commandfor`).
 */
function toggleFromModel(value: boolean): void {
  const content = anchorRef.value?.content;

  if (value) {
    renderContent();
  }

  if (!content || value === content.matches(':popover-open')) {
    return;
  }

  if (!value) {
    content.hidePopover();
  } else if (disabled) {
    open.value = false;
  } else {
    invoker.value = point || programmatic
      ? undefined
      : document.querySelector(`[commandfor="${CSS.escape(id)}"]`) ?? undefined;

    if (point?.buttons) {
      showAfterPress(content);
    } else {
      content.showPopover(source());
    }
  }
}

watch(open, toggleFromModel, { flush: 'post' });

/**
 * A menu mounted with `v-model` already true (like one whose activator was unmounted while it was open, and mounted
 * again) opens then, next to its activator
 */
onMounted(() => {
  if (open.value) {
    toggleFromModel(true);
  }
});

/** Programmatic path only: places the anchor at the point */
watch(() => point, async (value) => {
  pointOffset.value = undefined;

  if (value) {
    await nextTick();

    const origin = pointRef.value?.getBoundingClientRect();

    if (origin) {
      pointOffset.value = { x: value.x - origin.left, y: value.y - origin.top };
    }
  }
}, { immediate: true });

/**
 * Both paths, no standard for it: closes the menu when the route changes. Going back or forward only closes it, like
 * Vuetify's closeOnBack: the traversal is cancelled when the browser lets the page cancel it (same document, after a
 * user activation). A persistent menu lets it happen.
 */
useEventListener(() => (open.value && !persistent ? navigation : undefined), 'navigate', (e: Event) => {
  const navigate = e as NavigateEvent;

  if (navigate.navigationType === 'traverse' && navigate.cancelable) {
    navigate.preventDefault();
    open.value = false;
  } else if (navigate.destination.url !== location.href) {
    open.value = false;
  }
});

/**
 * Both paths, no standard for it: closes the menu when a scroll moves its anchor (the invoker or the point) from where
 * it was when the menu opened, like a card's menu when the page scrolls; a menu whose anchor stays put (a fixed app
 * bar, a sticky footer) stays open, like Vuetify's. Scroll events don't bubble: they're listened to in the capture
 * phase, ignoring the menu's own. The anchor's box is compared, not the menu's (through a transformed ancestor the menu
 * may follow a few frames later, as css-anchor-position-1 allows). The page's own scroll only counts along the axes it
 * scrolled: a move along another one is a layout change, not the scroll.
 */
useEventListener(() => (open.value && !persistent ? document : undefined), 'scroll', (e: Event) => {
  if (!(e.target instanceof Node) || anchorRef.value?.content?.contains(e.target)) {
    return;
  }

  const anchor = anchorElement();

  if (!anchor) {
    open.value = false;
  } else if (e.target.contains(anchor)) {
    const { x, y } = anchor.getBoundingClientRect();
    const opened = openedAt.value;
    const page = e.target === document;

    if (!opened
      || (x !== opened.box.x && (!page || window.scrollX !== opened.scrollX))
      || (y !== opened.box.y && (!page || window.scrollY !== opened.scrollY))) {
      open.value = false;
    }
  }
}, { capture: true, passive: true });
</script>
