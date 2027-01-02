import { test as base, type APIRequestContext, type Page } from '@playwright/test';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models/base-item-dto.js';
import type { VirtualFolderInfo } from '@jellyfin/sdk/lib/generated-client/models/virtual-folder-info.js';
import type { StartedTestContainer } from 'testcontainers';
import { atSpiSnapshot, cdpSnapshot, readsThroughAtSpi, startAccessibilitySession, type AccessibleNode } from './accessibility/tree.ts';
import { signIn } from './app/session.ts';
import { containerPath, fetchItems } from './media/generate.ts';
import { libraries, media, type LibraryKey, type MediaCase, type MediaId } from './media/recipes.ts';
import { json } from './wait.ts';
import { apiContext, containerLog, startServerIn, type Server } from './server/jellyfin.ts';
import { setUpServer } from './server/prepare.ts';
import { createUser, type User } from './server/users.ts';
import { runSetup, workerSetup } from './workers.ts';

/**
 * A page whose accessibility tree a test reads, as the engine gives it to assistive technologies
 */
export interface AccessibilityPage {
  page: Page;
  /** The platform API that gives the tree: CDP in Chromium, AT-SPI in Firefox and WebKit */
  api: 'AT-SPI' | 'CDP';
  /** The tree of the page's document; undefined while the engine has not exposed it yet */
  snapshot: () => Promise<AccessibleNode | undefined>;
}

interface Admin {
  api: APIRequestContext;
  userId: string;
}

interface WorkerFixtures {
  server: Server & { admin: Admin };
  admin: Admin;
  mediaItem: (id: MediaId) => BaseItemDto;
  libraryId: (key: LibraryKey) => string;
}

/**
 * A Jellyfin server of one test's own, for a test that acts on the whole server (its devices, a library's files, its
 * transcodes) or needs one whose startup wizard was not run
 */
export interface OwnServer extends Server {
  container: StartedTestContainer;
  /** None while the server's startup wizard was not run */
  admin?: Admin;
  mediaItem: (id: MediaId) => BaseItemDto;
}

interface TestFixtures {
  user: User;
  /** Signed in as the test's user */
  app: Page;
  /**
   * Starts a server of the test's own (one at most), removed after the test: with an administrator and the run's media,
   * or (with `wizard: false`) one whose startup wizard was not run
   */
  ownServer: (options?: { wizard?: boolean }) => Promise<OwnServer>;
  /**
   * A page of the app signed in as the test's user, in a browser of the test's own that plays into the worker's
   * PulseAudio server. A user's machine has an audio server, and so does the browser of this page.
   */
  audio: Page;
  /**
   * A blank page whose engine accessibility tree the test reads. In Chromium, a page of the worker's browser, read through
   * CDP. In Firefox and WebKit, whose trees only AT-SPI exposes, the page of a headed browser of the test's own, launched
   * by Playwright's server in a desktop session in Docker that starts for the test and is removed after it. For minimal
   * pages (`setContent`): the session's browser reaches no server of the run.
   */
  accessibility: AccessibilityPage;
}

/**
 * Finds the item of a media case among a server's items
 */
function findItem(items: BaseItemDto[], id: MediaId) {
  const mediaCase: MediaCase | undefined = media[id];

  if (!mediaCase) {
    throw new Error(`There is no recipe for the media case ${id}`);
  }

  const path = containerPath(mediaCase, mediaCase.files[0]!);
  const item = items.find(candidate => candidate.MediaSources?.some(source => source.Path === path));

  if (!item) {
    throw new Error(`The server has no item for the media case ${id} (${path})`);
  }

  return item;
}

/**
 * The environment of this process, for a browser that gets some variables besides it (Playwright gives a browser
 * either its own environment or this one)
 */
function environment() {
  return Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined));
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  server: [async ({}, use, workerInfo) => {
    const { server: { url, containerId, admin } } = workerSetup(workerInfo.parallelIndex);
    const api = await apiContext(url, admin.token, admin.deviceId);

    await use({ url, containerId, admin: { api, userId: admin.userId } });
    await api.dispose();
  }, { scope: 'worker' }],
  admin: [async ({ server }, use) => {
    await use(server.admin);
  }, { scope: 'worker' }],
  mediaItem: [async ({ admin }, use) => {
    const items = await fetchItems(admin.api, admin.userId);

    await use(id => findItem(items, id));
  }, { scope: 'worker' }],
  libraryId: [async ({ admin }, use) => {
    const folders = await json<VirtualFolderInfo[]>(admin.api.get('/Library/VirtualFolders'));

    await use((key) => {
      const id = folders.find(folder => folder.Name === libraries[key].name)?.ItemId;

      if (!id) {
        throw new Error(`The server has no library ${libraries[key].name}`);
      }

      return id;
    });
  }, { scope: 'worker' }],
  user: async ({ admin }, use) => {
    await use(await createUser(admin.api));
  },
  app: async ({ page, server, user }, use) => {
    await signIn(page, server.url, user);
    await use(page);

    // A request a test's route handler still holds when the test ends is not the test's failure (a test may close the page)
    if (!page.isClosed()) {
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    }
  },
  audio: async ({ playwright, browserName, launchOptions, channel, headless, baseURL, locale, server, user }, use, testInfo) => {
    const { pulse } = workerSetup(testInfo.parallelIndex);
    const browser = await playwright[browserName].launch({
      ...launchOptions,
      channel,
      headless,
      env: { ...environment(), PULSE_SERVER: pulse.server },
      // Playwright mutes Chromium's output by default
      ignoreDefaultArgs: ['--mute-audio']
    });
    const page = await (await browser.newContext({ baseURL, locale })).newPage();

    await signIn(page, server.url, user);
    await use(page);

    if (!page.isClosed()) {
      await page.unrouteAll({ behavior: 'ignoreErrors' });
    }

    await browser.close();
  },
  accessibility: async ({ playwright, browser, browserName, locale }, use, testInfo) => {
    if (!readsThroughAtSpi(browserName)) {
      const context = await browser.newContext({ locale });
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);

      await use({ page, api: 'CDP', snapshot: async () => await cdpSnapshot(cdp) });
      await context.close();

      return;
    }

    const { runId } = runSetup();
    const { testServerHost } = workerSetup(testInfo.parallelIndex);

    if (!testServerHost.accessibilityEndpoint) {
      throw new Error('The worker\'s network publishes no accessibility session: the global setup builds its image when the run has a Firefox or WebKit project');
    }

    const session = await startAccessibilitySession(runId, testServerHost.containerId);
    const sessionBrowser = await playwright[browserName].connect(testServerHost.accessibilityEndpoint, { launchOptions: { headless: false } });
    const page = await (await sessionBrowser.newContext({ locale })).newPage();

    await use({ page, api: 'AT-SPI', snapshot: async () => await atSpiSnapshot(session) });
    await sessionBrowser.close();

    if (testInfo.status !== testInfo.expectedStatus) {
      await testInfo.attach(`accessibility session ${session.getId().slice(0, 12)}`, { body: await containerLog(session.getId()), contentType: 'text/plain' });
    }

    await session.stop();
  },
  ownServer: async ({}, use, testInfo) => {
    const { runId, archive } = runSetup();
    const { testServerHost } = workerSetup(testInfo.parallelIndex);
    let own: OwnServer | undefined;

    await use(async ({ wizard = true } = {}) => {
      if (own) {
        throw new Error('A test gets one server of its own: its worker has one place for it');
      }

      const server = await startServerIn(runId, testServerHost);
      const started: OwnServer = {
        ...server,
        mediaItem: (id) => {
          throw new Error(`The server of the test has no media: ${id}`);
        }
      };

      own = started;

      if (wizard) {
        const admin = await setUpServer(server, archive);
        const api = await apiContext(server.url, admin.token, admin.deviceId);
        const items = await fetchItems(api, admin.userId);

        own = { ...started, admin: { api, userId: admin.userId }, mediaItem: id => findItem(items, id) };
      }

      return own;
    });

    if (own) {
      if (testInfo.status !== testInfo.expectedStatus) {
        await testInfo.attach(`server ${own.containerId.slice(0, 12)}`, { body: await containerLog(own.containerId), contentType: 'text/plain' });
      }

      await own.admin?.api.dispose();
      await own.container.stop();
    }
  }
});

export { expect } from '@playwright/test';
