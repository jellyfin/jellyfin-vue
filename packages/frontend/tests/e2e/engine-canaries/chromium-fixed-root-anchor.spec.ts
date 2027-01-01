import { expect, test } from '@jellyfin-vue/e2e/fixtures';

/*
 * Engine canary of Chromium's loss of the anchor of a popover whose anchor is inside a fixed-position ancestor, on a
 * minimal page: the display: none that JMenu gives a persistent menu while a modal dialog is open stays for as long as
 * this one stays green.
 */

/**
 * The page: a manual popover invoked by a button (its implicit anchor) inside a fixed header, like the app bar, placed
 * below it. Locking gives `<html>` what Vuetify's dialog scroll lock gives it (fixed, and its offsets and size), and
 * unlocking takes it away.
 */
const page = `<!doctype html>
<html><head><style>
  html.locked { position: fixed; top: 0px; left: 0px; width: 100%; height: 100%; }
  header { position: fixed; inset-block-start: 0; inset-inline: 0; block-size: 48px; display: flex; align-items: center; }
  #button { margin-inline-start: 400px; }
  #menu { margin: 0; inline-size: 200px; block-size: 80px; position-area: block-end span-inline-end; position-try-fallbacks: flip-block, flip-inline; }
  main { block-size: 3000px; }
</style></head>
<body>
  <header><button id="button" commandfor="menu" command="toggle-popover">button</button></header>
  <main></main>
  <div id="menu" popover="manual">menu</div>
</body></html>`;

test('Chromium leaves a popover at the window\'s top left corner once <html> has been fixed and static again', { tag: '@engine-canary' }, async ({ page: browserPage, browserName }) => {
  await browserPage.setContent(page);
  await browserPage.click('#button');
  await expect(browserPage.locator('#menu')).toBeVisible();

  /** Whether the popover touches the bottom of its button, once the page has drawn two frames */
  const placed = () => browserPage.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    const menu = document.querySelector('#menu')!.getBoundingClientRect();
    const button = document.querySelector('#button')!.getBoundingClientRect();

    return Math.abs(menu.top - button.bottom) <= 1 && Math.abs(menu.left - button.left) <= 1;
  });

  // The premise, in every engine: the popover is at its button
  expect(await placed(), 'the popover is placed at its button').toBe(true);

  await browserPage.evaluate(() => document.documentElement.classList.add('locked'));
  await placed();
  await browserPage.evaluate(() => document.documentElement.classList.remove('locked'));

  /*
   * Engine fixed: Chromium: remove the display: none that JMenu gives a persistent menu while a modal dialog is open
   * (and E17's comment) and this test. It is red once Chromium places the popover at its button again.
   */
  test.fail(browserName === 'chromium', 'Chromium leaves the popover at the window\'s top left corner');
  expect(await placed(), 'the popover is at its button once <html> is static again').toBe(true);
});
