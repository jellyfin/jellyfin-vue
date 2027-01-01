import type { Locator } from '@playwright/test';

/**
 * A box on the page, by its edges, in the window's coordinates
 */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * The box of something on the page
 * @param locator - The element
 */
export async function boxOf(locator: Locator): Promise<Box> {
  const box = await locator.boundingBox();

  if (!box) {
    throw new Error('The element has no box');
  }

  return { left: box.x, top: box.y, right: box.x + box.width, bottom: box.y + box.height };
}

/**
 * Whether two boxes share some area: boxes that only touch don't
 */
export const overlap = (a: Box, b: Box) => Math.min(a.right, b.right) > Math.max(a.left, b.left)
  && Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top);

/**
 * The centre of a box
 */
export const centreOf = (box: Box) => ({ x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 });

/**
 * Whether the element is the topmost one (or holds it) at a point of its own box: what the pointer reaches there
 * @param locator - The element
 * @param where - Where in its box, as fractions of its width and height: its centre unless told otherwise. An `inset` (in
 * pixels) takes the point that far inside the corner instead
 */
export async function isTopmost(locator: Locator, where?: { x: number; y: number } | { inset: 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight'; by: number }) {
  const point = where ?? { x: 0.5, y: 0.5 };

  return await locator.evaluate((element, target) => {
    const box = element.getBoundingClientRect();
    let x = box.left + (box.width * ('x' in target ? target.x : 0));
    let y = box.top + (box.height * ('y' in target ? target.y : 0));

    if ('inset' in target) {
      x = target.inset.endsWith('Left') ? box.left + target.by : box.right - target.by;
      y = target.inset.startsWith('top') ? box.top + target.by : box.bottom - target.by;
    }

    return element.contains(document.elementFromPoint(x, y));
  }, point);
}
