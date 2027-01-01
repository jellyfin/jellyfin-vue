import type { BaseItemDtoQueryResult } from '@jellyfin/sdk/lib/generated-client/models/base-item-dto-query-result.js';
import { expect, test } from '@jellyfin-vue/e2e/fixtures';
import { t } from '@jellyfin-vue/e2e/strings';
import { libraryMovieGenres } from '@jellyfin-vue/e2e/media';
import { json } from '@jellyfin-vue/e2e/wait';
import { exactly, navigate } from './helpers/app.ts';
import { chooseEntry } from './helpers/choosing.ts';
import { openLibraryCard, toolbarButton } from './helpers/library.ts';
import { recordRequests } from './helpers/network.ts';

/*
 * A library page opens on the view of its own library, and shows what its toolbar says: the type chosen in the type menu,
 * and the sort and filter that are applied.
 */

/** The Items requests of a library page (its grid's data) */
const items = (url: URL) => url.pathname.endsWith('/Items') && url.searchParams.has('parentId');

test('choosing a type in the library\'s type menu shows that type\'s items, and choosing it again keeps it', async ({ app, admin, libraryId, mediaItem }) => {
  const movies = libraryId('movies');
  const movie = mediaItem('library-movie-1');
  const { Items: genres = [] } = await json<BaseItemDtoQueryResult>(admin.api.get('/Genres', { params: { parentId: movies, userId: admin.userId } }));

  expect(genres.length, 'the server lists genres for the library').toBeGreaterThan(0);

  await openLibraryCard(app, movies, movie.Name ?? '');

  const main = app.getByRole('main');
  const requests = recordRequests(app, url => url.pathname.endsWith('/Genres'));
  const type = toolbarButton(app, 'type');

  await chooseEntry(app, type, t('genres'));
  await expect(main.getByRole('link', { name: exactly(genres[0]?.Name ?? '') }).first(), 'the genres are shown').toBeVisible();

  // The genres of the server, and nothing else, with one request
  for (const genre of genres) {
    await expect(main.getByRole('link', { name: exactly(genre.Name ?? '') }).first()).toBeVisible();
  }

  expect(requests.requests, 'the requests to the genres since the choice').toHaveLength(1);
  await expect(main.getByRole('link', { name: exactly(movie.Name ?? '') }), 'no movie is shown').toHaveCount(0);

  // Choosing the chosen type again keeps it, as the list is mandatory
  await chooseEntry(app, type, t('genres'));
  await expect(main.getByRole('link', { name: exactly(genres[0]?.Name ?? '') }).first(), 'the genres are still shown').toBeVisible();
  await expect(main.getByRole('link', { name: exactly(movie.Name ?? '') }), 'still no movie is shown').toHaveCount(0);
});

test('a library opens on its own default view, not on the type chosen in the previous one', async ({ app, libraryId, mediaItem }) => {
  const movies = libraryId('movies');
  const movie = mediaItem('library-movie-1');
  const genre = libraryMovieGenres[1] ?? '';

  await openLibraryCard(app, movies, movie.Name ?? '');
  await chooseEntry(app, toolbarButton(app, 'type'), t('genres'));
  await expect(app.getByRole('main').getByRole('link', { name: exactly(genre) }).first(), 'the genres are shown').toBeVisible();

  const requests = recordRequests(app, url => url.searchParams.has('parentId') || url.pathname.endsWith('/Genres'));

  await navigate(app, `/library/${libraryId('music')}`);

  // The album of the music library is its default view's item
  await expect(app.getByRole('main').getByRole('link', { name: exactly('Layout Album') }).first()).toBeVisible();

  const genres = requests.requests.filter(request => request.url.pathname.endsWith('/Genres'));

  expect(genres.map(request => request.url.pathname + request.url.search), 'the requests for genres made since the change of library').toEqual([]);
  expect(requests.requests.some(request => request.url.searchParams.get('includeItemTypes') === 'MusicAlbum'), 'the music library is requested as albums, its default view').toBe(true);
});

test('the sort and filter the page applies are the ones its toolbar shows, after a type without them', async ({ app, libraryId, mediaItem }) => {
  const movies = libraryId('movies');
  const movie = mediaItem('library-movie-1');
  const sent = recordRequests(app, items);
  const statusPanel = app.getByRole('button', { name: exactly(t('status')) });
  const filterName = app.getByRole('button', { name: exactly(t('filter')) });

  await openLibraryCard(app, movies, movie.Name ?? '');

  // Sort by rating, and filter the favourites: the menu of the filter stays open while it filters
  await chooseEntry(app, toolbarButton(app, 'sort'), t('rating'));
  await expect.poll(() => sent.requests.at(-1)?.url.searchParams.get('sortBy'), { message: 'the last Items request sorts by rating' }).toBe('CommunityRating');
  await toolbarButton(app, 'filter').click();
  await statusPanel.click();

  await app.getByRole('option', { name: exactly(t('favorite')) }).click();
  await expect.poll(() => sent.requests.at(-1)?.url.searchParams.get('filters'), { message: 'the last Items request filters the favourites' }).toBe('IsFavorite');
  await expect(statusPanel, 'the filter menu stays open while it filters').toBeVisible();
  await app.keyboard.press('Escape');
  await expect(statusPanel).toBeHidden();

  // A type without sort and filter: their buttons leave the toolbar
  await chooseEntry(app, toolbarButton(app, 'type'), t('genres'));
  await expect(filterName, 'the filter button is gone with the genres').toHaveCount(0);

  sent.clear();
  await chooseEntry(app, toolbarButton(app, 'type'), t('movies'));
  await expect.poll(() => sent.requests.length, { message: 'the movies are requested again' }).toBeGreaterThan(0);

  const last = sent.requests.at(-1)?.url.searchParams;

  expect.soft(last?.get('sortBy'), 'the sort of the request made on returning is the default').toBe('SortName');
  expect.soft(last?.get('filters'), 'the request made on returning has no filter').toBeNull();
  await expect.soft(toolbarButton(app, 'sort'), 'the sort button shows the default sort').toHaveText(t('sortByType', { type: t('name') }));
  await toolbarButton(app, 'filter').click();
  await statusPanel.click();
  await expect(app.getByRole('option', { selected: true }), 'no entry of the filter menu is ticked').toHaveCount(0);
});
