import { expect, type Locator, type Page } from '@playwright/test';

/**
 * The open menus of the page: its popovers that are open, but for the tooltips (which are popovers too) and the layer the
 * messages (snackbars) are shown in
 * @param page - A page of the app
 */
export function openMenus(page: Page) {
  return page.locator('[popover="auto"]:popover-open, [popover="manual"]:popover-open:not([role="tooltip"]):not(:has(> .v-snackbar))');
}

/**
 * The entries of a menu: its list's items, which are options where the list shows a selection
 * @param menu - The open menu
 */
export function menuEntries(menu: Locator) {
  return menu.getByRole('option').or(menu.getByRole('listitem')).or(menu.getByRole('menuitem'));
}

/**
 * The menu a button opens: the popover its invoker attribute (`commandfor`) names
 * @param page - A page of the app
 * @param button - The button that opens the menu, an invoker
 */
export async function menuOf(page: Page, button: Locator) {
  const id = await button.getAttribute('commandfor');

  if (!id) {
    throw new Error('The button is no invoker of a menu');
  }

  return page.locator(`[id=${JSON.stringify(id)}]`);
}

/**
 * Waits until an open menu has ended its opening: no animation runs on it, and its box is the same in two
 * consecutive checks. While it opens, its box is scaled and it may ignore the pointer.
 * @param menu - The open menu, or the list of its entries
 */
export async function opened(menu: Locator) {
  let previous: string | undefined;

  await expect.poll(async () => {
    const state = await menu.evaluate(async (list) => {
      // The opening animation may start from the first layout of the open menu, a frame after it opened
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

      // Only finite animations: a spinner in the menu runs for ever
      const animated = document.getAnimations().some((animation) => {
        const target = animation.effect instanceof KeyframeEffect ? animation.effect.target : undefined;

        return target && Number.isFinite(animation.effect?.getComputedTiming().endTime) && (target.contains(list) || list.contains(target));
      });
      const { x, y, width, height } = list.getBoundingClientRect();

      return animated ? undefined : JSON.stringify([x, y, width, height]);
    });
    const ended = state !== undefined && state === previous;

    previous = state;

    return ended;
  }, { message: 'the menu ends its opening' }).toBe(true);
}

/**
 * Opens the menu of a button with a click, and waits until the menu has ended its opening
 * @param page - A page of the app
 * @param button - The button that opens the menu, an invoker
 * @returns The menu once it is open
 */
export async function openMenu(page: Page, button: Locator) {
  const menu = await menuOf(page, button);

  await button.click();
  await expect(menu).toBeVisible();
  await opened(menu);

  return menu;
}

/**
 * What {@link recordMenuAnimations} keeps of an animation a popover started (with `Element.animate`)
 */
export interface PopoverAnimation {
  /** The popover's id */
  id: string;
  /** The animation's keyframes, as the browser resolves them */
  keyframes: ComputedKeyframe[];
  /** The animation's timing, as the browser resolves it */
  timing: EffectTiming;
  /** The popover's transform origin when the animation started */
  transformOrigin: string;
  /** The popover's layout box when it started, without the transform: its offset box (whole pixels), in the window's coordinates */
  layout: { x: number; y: number; width: number; height: number };
  /** The box of the popover's invoker (or else of its anchor's element), when the animation started */
  activator?: { x: number; y: number; width: number; height: number };
  /** When it started, in the page's time (`performance.now()`) */
  startedAt: number;
  /** When it finished, in the page's time; nothing while it runs or if it was cancelled */
  finishedAt?: number;
}

/**
 * What {@link recordMenuAnimations} keeps of a transition that ran on a popover
 */
export interface PopoverTransition {
  id: string;
  property: string;
  /** When it started (`transitionrun`), in the page's time (`performance.now()`) */
  startedAt: number;
}

export interface MenuRecords {
  animations: PopoverAnimation[];
  transitions: PopoverTransition[];
}

const recordsKey = '__e2eMenuRecords';

/**
 * Starts keeping what the popovers of the page animate: each animation they start with `Element.animate` (with its
 * keyframes, timing, and the boxes the menu and its button had at that moment) and each CSS transition that runs on them.
 * It works from now on, and on the pages the page loads later. Read them with {@link menuRecords}.
 * @param page - A page of the app
 */
export async function recordMenuAnimations(page: Page) {
  const install = (key: string) => {
    if (Object.hasOwn(globalThis, key)) {
      return;
    }

    const records: MenuRecords = { animations: [], transitions: [] };
    const box = (element: Element) => {
      const { x, y, width, height } = element.getBoundingClientRect();

      return { x, y, width, height };
    };
    const finished = async (animation: Animation, record: PopoverAnimation) => {
      try {
        await animation.finished;
        record.finishedAt = performance.now();
      } catch {
        // A cancelled animation never finishes
      }
    };

    const original: Element['animate'] = Reflect.get(Element.prototype, 'animate');

    Object.defineProperty(globalThis, key, { value: records });
    Element.prototype.animate = new Proxy(original, {
      apply(animate, element: Element, args: Parameters<Element['animate']>) {
        const animation: Animation = Reflect.apply(animate, element, args);

        if (element instanceof HTMLElement && element.matches('[popover]')) {
          const anchor = element.style.getPropertyValue('position-anchor');
          const activator = document.querySelector(`[commandfor="${CSS.escape(element.id)}"]`)
            ?? (anchor ? [...document.querySelectorAll<HTMLElement>('*')].find(candidate => candidate.style.getPropertyValue('anchor-name') === anchor) : undefined);
          const record: PopoverAnimation = {
            id: element.id,
            keyframes: (animation.effect as KeyframeEffect).getKeyframes(),
            timing: (animation.effect as KeyframeEffect).getTiming(),
            transformOrigin: getComputedStyle(element).transformOrigin,
            layout: { x: element.offsetLeft, y: element.offsetTop, width: element.offsetWidth, height: element.offsetHeight },
            activator: activator ? box(activator) : undefined,
            startedAt: performance.now()
          };

          records.animations.push(record);
          void finished(animation, record);
        }

        return animation;
      }
    });
    document.addEventListener('transitionrun', (event) => {
      if (event.target instanceof HTMLElement && event.target.matches('[popover]')) {
        records.transitions.push({ id: event.target.id, property: event.propertyName, startedAt: performance.now() });
      }
    }, { capture: true });
  };

  await page.addInitScript(install, recordsKey);
  await page.evaluate(install, recordsKey);
}

/**
 * What {@link recordMenuAnimations} has kept since the page loaded (or since {@link clearMenuRecords})
 * @param page - A page of the app
 */
export async function menuRecords(page: Page) {
  return await page.evaluate(key => (globalThis as unknown as Record<string, MenuRecords>)[key]!, recordsKey);
}

/**
 * Forgets what {@link recordMenuAnimations} has kept, to read only what follows
 * @param page - A page of the app
 */
export async function clearMenuRecords(page: Page) {
  await page.evaluate((key) => {
    const records = (globalThis as unknown as Record<string, MenuRecords>)[key]!;

    records.animations.length = 0;
    records.transitions.length = 0;
  }, recordsKey);
}
