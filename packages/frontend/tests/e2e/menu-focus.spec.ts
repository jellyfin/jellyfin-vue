import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { t } from '@jellyfin-vue/e2e/strings';
import { userButton } from './helpers/app.ts';
import { languageButton } from './helpers/language.ts';
import { cardButton, openCardMenu, openLibraryCard, toolbarButton } from './helpers/library.ts';
import { menuOf, opened } from './helpers/menus.ts';

/*
 * A menu opened with a click puts the focus on its first entry, and looks like a menu: rounded, with a shadow.
 */

const menus = {
  type: { firstEntry: t('movies') },
  sort: { firstEntry: t('name') },
  // The filter's entries are its panels, whose titles are buttons
  filter: { firstEntry: t('status') },
  language: { firstEntry: t('auto') },
  // The user's name and role come first, but take no action: the first entry that does one is the first to take the focus
  user: { firstEntry: t('metadataEditor') },
  card: { firstEntry: t('shuffle') }
};

for (const [which, { firstEntry }] of Object.entries(menus)) {
  test(`the ${which} menu opened with a click has the focus on its first entry and the look of a menu`, async ({ app, libraryId, mediaItem }) => {
    const card = await openLibraryCard(app, libraryId('movies'), mediaItem('library-movie-7').Name ?? '');
    const button = {
      type: toolbarButton(app, 'type'),
      sort: toolbarButton(app, 'sort'),
      filter: toolbarButton(app, 'filter'),
      language: languageButton(app),
      user: userButton(app),
      card: cardButton(card, 'menu')
    }[which as keyof typeof menus];

    // This opening is the menu's first, before it has rendered any entry
    if (which === 'card') {
      await openCardMenu(card);
    } else {
      await button.click();
    }

    const menu = await menuOf(app, button);

    await expect(menu).toBeVisible();
    await opened(menu);

    const surface = await menu.evaluate((element) => {
      const { borderTopLeftRadius, boxShadow, backgroundColor } = getComputedStyle(element);

      return { radius: Number(borderTopLeftRadius.replace('px', '')), boxShadow, backgroundColor };
    });

    expect(surface.radius, 'the menu has rounded corners').toBeGreaterThan(0);
    // A shadow's layer ends with its blur and its spread: a layer with no blur draws nothing
    expect(surface.boxShadow, 'the menu has a shadow').toMatch(/ [1-9]\d*px -?\d+px(?:,|$)/);
    expect(surface.backgroundColor, 'the popover has no background of its own').toBe('rgba(0, 0, 0, 0)');

    // The focus is judged last: the entry that has it is in the menu, and it is the first one
    const focused = menu.locator(':focus');

    await expect(focused, `the focus is on the menu's first entry, ${firstEntry}`).toHaveText(firstEntry);
  });
}
