import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { userButton } from './helpers/app.ts';
import { cardButton, openLibraryCard, toolbarButton } from './helpers/library.ts';
import { menuOf, opened } from './helpers/menus.ts';
import { watchClosing } from './helpers/toggles.ts';

/*
 * A menu's button tells assistive technologies whether its menu is open.
 */

const buttons = ['card', 'sort', 'user'] as const;

for (const which of buttons) {
  test(`the ${which} menu's button tells whether its menu is open, collapsed already as the menu starts closing`, async ({ app, libraryId, mediaItem }) => {
    const card = await openLibraryCard(app, libraryId('movies'), mediaItem('library-movie-7').Name ?? '');
    const button = { card: cardButton(card, 'menu'), sort: toolbarButton(app, 'sort'), user: userButton(app) }[which];
    const menu = await menuOf(app, button);

    await expect(button, 'closed, the button tells its menu is').toHaveAttribute('aria-expanded', 'false');

    if (which === 'card') {
      await card.hover();
    }

    await button.click();
    await expect(menu).toBeVisible();
    await opened(menu);
    await expect(button, 'open, the button tells it').toHaveAttribute('aria-expanded', 'true');

    // What the button says at the moment the menu's `toggle` event tells it has closed
    const atToggle = await watchClosing(menu, { selector: `[commandfor=${JSON.stringify(await menu.getAttribute('id'))}]`, attribute: 'aria-expanded' });

    await app.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(button, 'closed again, the button tells it').toHaveAttribute('aria-expanded', 'false');
    expect(await atToggle(), 'the button already tells its menu is closed when the menu says it has closed').toBe('false');
  });
}

test('the tooltip of a menu\'s button tells nothing of the menu', async ({ app, libraryId, mediaItem, user }) => {
  await openLibraryCard(app, libraryId('movies'), mediaItem('library-movie-7').Name ?? '');
  await userButton(app).hover();

  const tooltip = app.getByRole('tooltip').filter({ hasText: user.name });

  await expect(tooltip, 'the button\'s tooltip shows the user\'s name').toBeVisible();

  const attributes = await tooltip.evaluate(element => [element, ...element.querySelectorAll('*')].flatMap(part => part.getAttributeNames())
    .filter(name => ['aria-expanded', 'aria-haspopup', 'commandfor', 'command'].includes(name)));

  expect(attributes, 'the menu\'s attributes on the tooltip or what it holds').toEqual([]);
});
