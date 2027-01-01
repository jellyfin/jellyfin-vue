import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { boxOf, centreOf, isTopmost } from './helpers/geometry.ts';
import { hoverCard, shapeBox } from './helpers/cards.ts';
import { cardButton, itemCard, openLibraryCard } from './helpers/library.ts';
import { navigate } from './helpers/app.ts';

/*
 * A card's buttons keep clear of each other: its play button is at the centre of its picture, and where the bottom
 * buttons wrap on a narrow card, the play button moves out of their way.
 */

test('the play button of a wide card is at the centre of its picture', async ({ app, libraryId, mediaItem }) => {
  const card = await openLibraryCard(app, libraryId('movies'), mediaItem('playable').Name ?? '');

  await hoverCard(card);

  const picture = centreOf(await shapeBox(card));
  const play = centreOf(await boxOf(cardButton(card, 'play')));

  // Layout rounding, at most 1 px
  expect(Math.abs(play.x - picture.x), 'the play button\'s centre from the picture\'s, across').toBeLessThanOrEqual(1);
  expect(Math.abs(play.y - picture.y), 'the play button\'s centre from the picture\'s, down').toBeLessThanOrEqual(1);
});

test.describe('on a narrow card', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the play button takes its click, and the rest of the card opens the item', async ({ app, libraryId, mediaItem }) => {
    const item = mediaItem('playable');
    const name = item.Name ?? '';
    const card = await openLibraryCard(app, libraryId('movies'), name);
    const play = cardButton(card, 'play');

    await hoverCard(card);
    await expect(play).toBeVisible();

    expect(await isTopmost(play), 'the play button is what the pointer reaches at its centre').toBe(true);
    await play.click();
    await expect(app, 'a click on the play button plays the item').toHaveURL(url => url.hash === '#/playback/video');

    // Back on the library, a click on the card's picture beside its bottom buttons opens the item
    await app.goBack();

    const again = await itemCard(app, name);

    await expect(again).toBeVisible();
    await hoverCard(again);

    const picture = await boxOf(again.getByRole('link').first());
    const played = await boxOf(cardButton(again, 'played'));

    expect(played.left, 'room at the left of the bottom buttons').toBeGreaterThan(picture.left + 2);
    await again.getByRole('link').first().click({ position: { x: (played.left - picture.left) / 2, y: (picture.bottom - picture.top) / 2 } });
    await expect(app, 'a click beside the buttons opens the item').toHaveURL(url => url.hash === `#/item/${item.Id}`);
  });

  test('the smallest cards on the home page keep their bottom buttons inside and clickable', async ({ app }) => {
    await navigate(app, '/');

    // The libraries' cards, the smallest ones
    for (const name of ['Movies', 'Music']) {
      const card = await itemCard(app, name);

      await hoverCard(card);

      const shape = await shapeBox(card);
      // The bottom buttons: all but the play button, which is over the picture's centre
      const buttons = card.getByRole('button').filter({ hasNot: app.locator('[class~="i-mdi:play"], [class~="i-mdi-play"]') });

      expect(await buttons.count(), `the ${name} card has its buttons`).toBeGreaterThan(0);

      const all = await buttons.all();

      for (const [index, button] of all.entries()) {
        const box = await boxOf(button);

        expect.soft(box.left >= shape.left - 1 && box.right <= shape.right + 1 && box.top >= shape.top - 1 && box.bottom <= shape.bottom + 1, `button ${index + 1} of the ${name} card lies inside its shape`).toBe(true);
        expect.soft(await isTopmost(button), `button ${index + 1} of the ${name} card is what the pointer reaches at its centre`).toBe(true);
      }
    }
  });
});
