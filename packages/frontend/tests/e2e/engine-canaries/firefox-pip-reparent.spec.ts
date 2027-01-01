import { expect, test } from '@jellyfin-vue/e2e/fixtures';

/*
 * Canary of an engine deviation the mini player's picture-in-picture tests name: a video in picture-in-picture that is moved
 * to another place of the document stays there. A minimal page, no app.
 */

test('a video in picture-in-picture moved to another parent stays in picture-in-picture', { tag: '@engine-canary' }, async ({ browserName, page }) => {
  await page.setContent(`
    <button id="enter">enter</button><div id="from"><video id="video" muted></video></div><div id="to"></div>
    <script>
      // A picture the page draws itself, so the page needs no media file
      const canvas = document.createElement('canvas');
      const video = document.querySelector('#video');

      canvas.width = 320;
      canvas.height = 180;
      setInterval(() => canvas.getContext('2d').fillRect(0, 0, 320, 180), 30);
      video.srcObject = canvas.captureStream(30);
      void video.play();
      document.getElementById('enter').onclick = () => video.requestPictureInPicture();
    </script>`);

  // Playwright's WebKit has no Picture-in-Picture API: the mini player has no button there either, and nothing to keep
  if (!await page.evaluate(() => 'pictureInPictureEnabled' in document && document.pictureInPictureEnabled)) {
    return;
  }

  await page.getByRole('button', { name: 'enter' }).click();
  await expect.poll(async () => await page.evaluate(() => document.pictureInPictureElement === document.querySelector('#video')), { message: 'the video enters picture-in-picture' }).toBe(true);

  // Read in the same task as the move: an engine that leaves picture-in-picture on a move does it inside the move itself
  const stays = await page.evaluate(() => {
    document.querySelector('#to')!.append(document.querySelector('#video')!);

    return document.pictureInPictureElement === document.querySelector('#video');
  });

  /*
   * Engine deviation: Firefox 162 (Playwright's 162.0.1 and the stock 162.0.2) closes the picture-in-picture window at
   * once when its video is moved to another place of the document (appendChild, insertBefore and `moveBefore` alike);
   * Chromium 161 and Chrome 157 keep it. No spec requires either: Picture-in-Picture, section 3.2
   * (https://w3c.github.io/picture-in-picture/), lets the user agent leave picture-in-picture when the video "enters a state
   * that is considered not compatible", and says nothing about moves. Mozilla bug 1667458 tracks the difference. Standard
   * signal: `leavepictureinpicture`. Removal: when a stable Firefox keeps the window through the move, this test passes and
   * Playwright reports it as failed ("expected to fail"): delete this annotation and the marker of the mini player's
   * picture-in-picture test that names this test.
   */
  test.fail(browserName === 'firefox', 'Firefox closes the picture-in-picture window when the video moves');
  expect(stays, 'the video stays in picture-in-picture').toBe(true);
});
