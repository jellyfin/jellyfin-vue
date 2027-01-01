import { expect, test } from '@jellyfin-vue/e2e/fixtures';

/*
 * Engine canary of Firefox bug 1993692 (https://bugzilla.mozilla.org/show_bug.cgi?id=1993692), on a minimal page: the
 * accepted deviation that JMenu's note describes, and the Firefox markers of the tests of the menus of a virtual grid's
 * cards, stay for as long as this one stays green.
 */

/**
 * The page: two buttons that each invoke a popover placed above it (`position-area: top`, its implicit anchor being the
 * invoker), the second one inside an ancestor moved with the standalone `translate` property, the way the virtual grid
 * places its items. The first is the control: it is placed at its button everywhere.
 */
const page = `<!doctype html>
<html><head><style>
  body { margin: 0; padding-top: 300px; height: 2000px; }
  .menu { position-anchor: auto; position-area: top; margin: 0; padding: 0; border: 0; width: 50px; height: 100px; }
  #moved { translate: 0 456px; width: 300px; height: 200px; }
</style></head>
<body>
  <button id="plain" commandfor="plainMenu" command="toggle-popover">plain</button>
  <div id="plainMenu" class="menu" popover="auto">menu</div>
  <div id="moved"><button id="button" commandfor="menu" command="toggle-popover">moved</button></div>
  <div id="menu" class="menu" popover="auto">menu</div>
</body></html>`;

test('Firefox places a popover where its button would be without the translate of its ancestor', { tag: '@engine-canary' }, async ({ page: browserPage, browserName }) => {
  await browserPage.setContent(page);

  /** How far the popover's bottom edge is from the top edge of its button, once the popover is open and placed */
  const gapOf = async (button: string, menu: string) => {
    const opened = browserPage.evaluate(id => new Promise<void>((resolve) => {
      document.querySelector(id)!.addEventListener('toggle', () => resolve(), { once: true });
    }), menu);

    await browserPage.click(button);
    await opened;

    return await browserPage.evaluate(async ([buttonId, menuId]) => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

      const top = document.querySelector(buttonId!)!.getBoundingClientRect().top;

      return document.querySelector(menuId!)!.getBoundingClientRect().bottom - top;
    }, [button, menu]);
  };

  // The premise, in every engine: a popover is placed right above its button (no gap) when no ancestor is moved
  expect(await gapOf('#plain', '#plainMenu'), 'the popover of a button no ancestor moves touches it').toBe(0);

  // Chromium and WebKit place it at the moved button; Firefox at the button's place without the translate (456px above)
  const gap = await gapOf('#button', '#menu');

  expect(gap === 0, browserName === 'firefox'
    ? 'Engine fixed: Firefox 1993692: make the Firefox markers of the card menus\' tests strict, delete the note in JMenu and this test'
    : `${browserName} places the popover away from its button inside a moved ancestor`).toBe(browserName !== 'firefox');
});
