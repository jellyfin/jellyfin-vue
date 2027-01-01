import { named } from '@jellyfin-vue/e2e/accessibility';
import { expect, test } from '@jellyfin-vue/e2e/fixtures';

/*
 * Engine canary of Firefox's missing mapping of a popover's commandfor invoker to an expanded state (no Mozilla bug is
 * filed; bug 1975768 only added the accessible relation), on a minimal page: the aria-expanded that JMenu puts on its
 * button stays for as long as this one stays green.
 */

/**
 * The page: a button that opens a popover through commandfor and command, with no ARIA attribute, and a button whose text
 * the test changes after the opening (a later change to wait for)
 */
const page = `<!doctype html>
<html lang="en"><head><title>commandfor invoker</title></head>
<body>
  <button commandfor="menu" command="toggle-popover">Menu</button>
  <div id="menu" popover><button>Entry</button></div>
  <button id="later">Before</button>
</body></html>`;

test('Firefox maps no expanded state for a button that opens a popover through commandfor', { tag: '@engine-canary' }, async ({ accessibility: { page: browserPage, snapshot }, browserName }) => {
  /** How many nodes of the page's tree have a name; undefined while the engine has not exposed the page */
  const count = async (name: string) => {
    const tree = await snapshot();

    return tree ? named(tree, name).length : undefined;
  };
  const button = async () => named(await snapshot(), 'Menu')[0];

  await browserPage.setContent(page);
  await expect.poll(async () => await count('Menu'), { message: 'the button is in the tree' }).toBe(1);

  const closed = (await button())?.expanded;
  const opened = browserPage.evaluate(() => new Promise<void>((resolve) => {
    document.querySelector('#menu')!.addEventListener('toggle', () => {
      resolve();
    }, { once: true });
  }));

  await browserPage.getByRole('button', { name: 'Menu' }).click();
  await opened;
  await expect.poll(async () => await count('Entry'), { message: 'the open popover is in the tree' }).toBe(1);

  // A change after the opening, once in the tree, proves the tree has every change of the opening
  await browserPage.locator('#later').evaluate((later) => {
    later.textContent = 'After';
  });
  await expect.poll(async () => await count('After'), { message: 'the later change is in the tree' }).toBe(1);

  const open = (await button())?.expanded;

  // Chromium, Chrome and WebKit map the button as expandable, expanded once the popover is open; Firefox maps neither
  expect([closed, open], browserName === 'firefox'
    ? 'Engine fixed: Firefox maps the expanded state of commandfor invokers: delete aria-expanded from JMenu\'s button and this test'
    : `${browserName} doesn't map the expanded state of a commandfor invoker`).toStrictEqual(browserName === 'firefox' ? [undefined, undefined] : [false, true]);
});
