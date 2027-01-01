import { named } from '@jellyfin-vue/e2e/accessibility';
import { expect, test } from '@jellyfin-vue/e2e/fixtures';

/*
 * Engine canary of Firefox bug 2096798 (https://bugzilla.mozilla.org/show_bug.cgi?id=2096798, fixed in Firefox 163), on a
 * minimal page: JMenu's workaround, aria-expanded turning "false" at beforetoggle, stays for as long as this one stays
 * green and a supported Firefox is older than 163.
 */

/**
 * The page: a menu button that opens its popover through commandfor and tells its state with aria-expanded, which the
 * popover's toggle event sets when it opens, and a button whose text the test changes after the closing (a later change
 * to wait for). The test closes the popover, then sets aria-expanded to "false" in the same task, after a layout: the
 * popover leaves Firefox's accessibility tree and the button's state changes in one update, which is the bug's
 * reproduction in every run (an Escape leaves it to the timing of the toggle task).
 */
const page = `<!doctype html>
<html lang="en"><head><title>expanded state after a close</title></head>
<body>
  <button id="button" commandfor="menu" command="toggle-popover" aria-haspopup="menu" aria-expanded="false">Menu</button>
  <div id="menu" popover><button autofocus>Entry 1</button><button>Entry 2</button></div>
  <button id="later">Before</button>
  <script>
    document.querySelector('#menu').addEventListener('toggle', (event) => {
      if (event.newState === 'open') {
        document.querySelector('#button').setAttribute('aria-expanded', 'true');
      }
    });
  </script>
</body></html>`;

test('Firefox keeps a menu button expanded when its popover closes in the task that sets aria-expanded to false', { tag: '@engine-canary' }, async ({ accessibility: { page: browserPage, snapshot }, browserName }) => {
  /** How many nodes of the page's tree have a name; undefined while the engine has not exposed the page */
  const count = async (name: string) => {
    const tree = await snapshot();

    return tree ? named(tree, name).length : undefined;
  };
  const expanded = async () => named(await snapshot(), 'Menu')[0]?.expanded;

  await browserPage.setContent(page);
  await expect.poll(expanded, { message: 'the closed button is in the tree' }).toBe(false);

  const opened = browserPage.evaluate(() => new Promise<void>((resolve) => {
    document.querySelector('#menu')!.addEventListener('toggle', () => {
      resolve();
    }, { once: true });
  }));

  await browserPage.getByRole('button', { name: 'Menu' }).click();
  await opened;
  await expect.poll(expanded, { message: 'the button reads expanded once its popover is open' }).toBe(true);

  await browserPage.evaluate(() => {
    document.querySelector<HTMLElement>('#menu')!.hidePopover();
    // A layout, so that the popover leaves the accessibility tree before aria-expanded changes, in the same task
    document.body.getBoundingClientRect();
    document.querySelector('#button')!.setAttribute('aria-expanded', 'false');
  });
  await expect.poll(async () => await count('Entry 1'), { message: 'the closed popover has left the tree' }).toBe(0);

  // A change after the closing, once in the tree, proves the tree has every change of the closing
  await browserPage.locator('#later').evaluate((later) => {
    later.textContent = 'After';
  });
  await expect.poll(async () => await count('After'), { message: 'the later change is in the tree' }).toBe(1);

  // Firefox 162 still says expanded; Chromium, Chrome and WebKit say collapsed
  expect(await expanded(), browserName === 'firefox'
    ? 'Engine fixed: Firefox 2096798: delete the aria-expanded reset at beforetoggle in JMenu and this test, once every supported Firefox is 163 or later (browserslist)'
    : `${browserName} keeps the button expanded after its popover closed`).toBe(browserName === 'firefox');
});
