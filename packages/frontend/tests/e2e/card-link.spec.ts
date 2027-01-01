import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models/base-item-dto.js';
import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { json } from '@jellyfin-vue/e2e/wait';
import { t } from '@jellyfin-vue/e2e/strings';
import { hoverCard } from './helpers/cards.ts';
import { cardButton, libraryToolbar, openCardMenu, openLibraryCard, titleLink } from './helpers/library.ts';

/*
 * A card's link holds only its picture: its buttons are beside the link, not inside it.
 */

test('a card\'s link holds only its picture, and its buttons act without opening the item', async ({ app, admin, user, libraryId, mediaItem }) => {
  const item = mediaItem('library-movie-10');
  const name = item.Name ?? '';
  const card = await openLibraryCard(app, libraryId('movies'), name);
  // The card's first link is its picture's: the title's follows
  const link = card.getByRole('link').first();
  const itemPage = `#/item/${item.Id}`;
  const userData = async () => (await json<BaseItemDto>(admin.api.get(`/Users/${user.id}/Items/${item.Id}`))).UserData;

  await expect(link, 'the picture\'s link goes to the item').toHaveAttribute('href', await titleLink(app, card, name).getAttribute('href') ?? '');
  await hoverCard(card);
  await expect(cardButton(card, 'play'), 'the card shows its buttons while the pointer is over it').toBeVisible();

  expect(await link.getByRole('button').count(), 'the buttons inside the picture\'s link').toBe(0);

  // The buttons act on the item without leaving the library
  expect((await userData())?.IsFavorite, 'the item starts out not favourite').toBe(false);
  await cardButton(card, 'like').click();
  await expect.poll(async () => (await userData())?.IsFavorite, { message: 'the like button makes the item a favourite' }).toBe(true);
  expect(new URL(app.url()).hash, 'the like button leaves the address as it was').not.toBe(itemPage);

  expect((await userData())?.Played, 'the item starts out not played').toBe(false);
  await cardButton(card, 'played').click();
  await expect.poll(async () => (await userData())?.Played, { message: 'the played button marks the item as played' }).toBe(true);
  expect(new URL(app.url()).hash, 'the played button leaves the address as it was').not.toBe(itemPage);

  const hash = new URL(app.url()).hash;

  await openCardMenu(card);
  await expect(app.getByRole('listitem').filter({ visible: true }).first(), 'the ⋮ opens the card\'s menu').toBeVisible();
  expect(new URL(app.url()).hash, 'the ⋮ leaves the address as it was').toBe(hash);
});

test('keyboard focus on a card\'s link draws a ring around the card', async ({ app, libraryId, mediaItem }) => {
  await openLibraryCard(app, libraryId('movies'), mediaItem('library-movie-10').Name ?? '');

  const links = app.getByRole('main').getByRole('link');
  const first = links.first();

  /*
   * The tabbable element before the first card link gets the focus by hand (after a key press, which makes the focus
   * visible): Tab through the app bar would go through the search field, which navigates
   */
  await app.keyboard.press('Shift');
  await libraryToolbar(app).getByRole('button', { name: t('play'), exact: true }).focus();
  await app.keyboard.press('Tab');
  await expect(first, 'Tab reaches the first card\'s link').toBeFocused();
  expect(await first.evaluate(element => element.matches(':focus-visible')), 'the focus is visible').toBe(true);

  // The picture of the page's transition and the card's own may still animate
  await expect.poll(() => app.evaluate(() => document.getAnimations().some(animation => Number.isFinite(animation.effect?.getComputedTiming().endTime) && animation.playState === 'running')), { message: 'the animations end' }).toBe(false);
  await first.evaluate((element) => {
    element.scrollIntoView({ block: 'center', behavior: 'instant' });
  });
  await app.mouse.move(1, 1);

  const box = await first.boundingBox();

  if (!box) {
    throw new Error('The card\'s link has no box');
  }

  const band = 8;
  const clip = { x: box.x - band, y: box.y - band, width: box.width + (2 * band), height: box.height + (2 * band) };
  const focused = await app.screenshot({ clip, animations: 'disabled' });

  await first.evaluate(element => element.blur());

  const blurred = await app.screenshot({ clip, animations: 'disabled' });

  expect(focused.equals(blurred), 'the card and the 8 px around it look the same with and without the focus').toBe(false);
});
