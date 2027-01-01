import { expect, test } from '@jellyfin-vue/e2e/fixtures';

/*
 * Engine canary of WebKit bug 336529 (https://bugs.webkit.org/show_bug.cgi?id=336529, spec issue
 * https://github.com/whatwg/html/issues/13360), on a minimal page: JMenu's close on fullscreenchange stays for as long
 * as this one stays green.
 */

/**
 * The page: an auto popover that records its beforetoggle events, and a key that makes the stage fullscreen (a click
 * would light dismiss the popover). `entered` settles at the fullscreenchange event.
 */
const page = `<!doctype html>
<html><body>
  <div id="stage">stage</div>
  <div id="menu" popover="auto">menu</div>
  <script>
    const events = [];
    const menu = document.querySelector('#menu');

    menu.addEventListener('beforetoggle', event => events.push(event.newState));
    menu.showPopover();
    window.events = events;
    window.entered = new Promise(resolve => document.addEventListener('fullscreenchange', resolve, { once: true }));
    addEventListener('keydown', () => document.querySelector('#stage').requestFullscreen());
  </script>
</body></html>`;

test('WebKit hides an open popover without firing beforetoggle when an element enters fullscreen', { tag: '@engine-canary' }, async ({ page: browserPage, browserName }) => {
  await browserPage.setContent(page);
  await browserPage.keyboard.press('f');

  const { open, events } = await browserPage.evaluate(async () => {
    const page = globalThis as unknown as { events: string[]; entered: Promise<unknown> };

    await page.entered;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    return { open: document.querySelector('#menu')!.matches(':popover-open'), events: page.events };
  });

  // The popover is hidden in every engine; the events are what they differ in
  expect(open, 'the popover is no longer open in fullscreen').toBe(false);

  /*
   * Engine fixed: WebKit: remove JMenu's close on fullscreenchange (and its note) and this test. It is red once WebKit
   * fires beforetoggle when fullscreen hides a popover.
   */
  test.fail(browserName === 'webkit', 'WebKit fires no beforetoggle when fullscreen hides a popover');
  expect(events, 'the popover\'s beforetoggle fires when fullscreen hides it').toEqual(['open', 'closed']);
});
