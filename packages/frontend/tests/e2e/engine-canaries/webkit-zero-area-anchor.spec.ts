import type { Page } from '@playwright/test';
import { expect, test } from '@jellyfin-vue/e2e/fixtures';

/*
 * Engine canary of WebKit's treatment of a zero-area anchor inside a clipping box (no WebKit bug is filed; related:
 * https://bugs.webkit.org/show_bug.cgi?id=289743, comment 4), on a minimal page: the size of the point that JMenu
 * anchors a right-click menu to stays as it is for as long as this one stays green.
 */

/**
 * The page: a manual popover placed below an anchor inside a box that clips (`overflow: hidden`, like the card's
 * `contain: strict` or the queue's scroller), with a button in it. The anchor is a point, as JMenu's is: the second
 * variant gives it the size of a pixel, the first is a zero-area anchor.
 */
const page = (size: string) => `<!doctype html>
<html><head><style>
  body { margin: 0; }
  #clip { position: relative; margin: 60px 0 0 60px; width: 300px; height: 200px; overflow: hidden; }
  #anchor { anchor-name: --point; position: absolute; left: 150px; top: 100px; ${size} }
  #menu { position: fixed; inset: auto; margin: 0; padding: 0; border: 0; width: 160px; position-anchor: --point; position-area: bottom span-right; }
  #entry { display: block; width: 160px; height: 60px; margin: 0; border: 0; }
</style></head>
<body>
  <div id="clip"><span id="anchor"></span></div>
  <div id="menu" popover="manual"><button id="entry">entry</button></div>
</body></html>`;

/** Whether a click, with the mouse, on the popover's entry reaches it (it's painted and takes clicks) */
async function reachesEntry(browserPage: Page, size: string): Promise<boolean> {
  await browserPage.setContent(page(size));
  await browserPage.evaluate(async () => {
    document.querySelector<HTMLElement>('#menu')!.showPopover();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });

  const box = (await browserPage.locator('#entry').boundingBox())!;

  // The listener is in place before the click is made: the two are separate calls to the browser
  await browserPage.evaluate(() => {
    Reflect.set(globalThis, '__e2eReached', new Promise<string>((resolve) => {
      addEventListener('click', event => resolve((event.target as Element).id), { capture: true, once: true });
    }));
  });
  await browserPage.mouse.click(box.x + (box.width / 2), box.y + (box.height / 2));

  return await browserPage.evaluate(async () => await (Reflect.get(globalThis, '__e2eReached') as Promise<string>)) === 'entry';
}

test('WebKit hides a popover anchored to a zero-area anchor inside a clipping box', { tag: '@engine-canary' }, async ({ page: browserPage, browserName }) => {
  // The premise, in every engine: with the size of a pixel, the popover takes clicks
  expect(await reachesEntry(browserPage, 'width: 1px; height: 1px;'), 'the popover of a 1px anchor takes clicks').toBe(true);

  /*
   * Engine fixed: WebKit: the point that JMenu anchors the menu to no longer needs the size of the pointer's contact
   * (see the note where the point is rendered), and this test is removed. It is red once WebKit paints the popover of a
   * zero-area anchor too.
   */
  test.fail(browserName === 'webkit', 'WebKit hides the popover of a zero-area anchor inside a clipping box');
  expect(await reachesEntry(browserPage, 'width: 0; height: 0;'), 'the popover of a zero-area anchor takes clicks').toBe(true);
});
