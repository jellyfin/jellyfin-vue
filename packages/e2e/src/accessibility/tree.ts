/**
 * The accessibility trees of the engines, as assistive technologies get them: Chromium's through CDP, Firefox's and
 * WebKit's through AT-SPI, in a desktop session in Docker (this folder's image) whose browsers Playwright's server launches.
 */
import type { CDPSession, FullConfig } from '@playwright/test';
import playwrightPackage from '@playwright/test/package.json' with { type: 'json' };
import { GenericContainer, getContainerRuntimeClient, ImageName, Wait, type StartedTestContainer } from 'testcontainers';
import { getDockerfileImages } from 'testcontainers/build/utils/dockerfile-parser.js';
import { hangGuardMs } from '@jellyfin-vue/configs/playwright';
import { runLabel } from '../server/jellyfin.ts';

const folder = new URL('.', import.meta.url).pathname;

const accessibilityImage = 'jellyfin-vue-e2e-accessibility';

/**
 * The image is built for the suite's Playwright version: its server and browsers are the ones the tests' Playwright expects
 */
const buildArgs = { PLAYWRIGHT_VERSION: playwrightPackage.version };

/**
 * The label of a session container, with the network host it runs in as its value
 */
const sessionLabel = 'org.jellyfin-vue.e2e.accessibility-of';

/**
 * A node of an engine's accessibility tree
 */
export interface AccessibleNode {
  /** The role as the engine's platform API names it: AT-SPI's ("push button") or Blink's, through CDP ("button") */
  role: string;
  name: string;
  /**
   * Whether assistive technologies read it as expanded; undefined when it can't expand (AT-SPI's `expandable` and
   * `expanded` states, CDP's `expanded` property)
   */
  expanded?: boolean;
  /** Its states by the API's own names: AT-SPI's (`expandable`, `has-popup`...) or CDP's true properties (`focusable`...) */
  states: string[];
  children: AccessibleNode[];
}

interface AtSpiNode {
  role: string;
  name: string;
  states: string[];
  children: AtSpiNode[];
}

/**
 * Whether an engine's tree is read through AT-SPI: every engine but Chromium, whose tree CDP gives
 */
export function readsThroughAtSpi(browserName: string) {
  return browserName !== 'chromium';
}

/**
 * Whether a run needs the accessibility image: one of the projects it runs is an engine read through AT-SPI
 */
export function needsAccessibilityImage(config: FullConfig) {
  return config.filteredProjects.some(project => readsThroughAtSpi(project.use.browserName ?? 'chromium'));
}

/**
 * Builds the accessibility image, or finds it built (Docker's build cache), and keeps it
 */
export async function buildAccessibilityImage() {
  return await GenericContainer.fromDockerfile(folder).withBuildArgs(buildArgs).build(accessibilityImage, { deleteOnExit: false });
}

/**
 * The image the suite builds for the accessibility trees, and the image it is built from
 */
export async function accessibilityImages() {
  const bases = await getDockerfileImages(`${folder}Dockerfile`, buildArgs);

  return [accessibilityImage, ...bases.map(image => image.string)];
}

/**
 * The port of Playwright's server in a session: the image's single exposed TCP port
 */
export async function accessibilityServerPort() {
  const client = await getContainerRuntimeClient();
  const image = await client.image.inspect(ImageName.fromString(accessibilityImage));
  const ports = Object.keys(image.Config.ExposedPorts)
    .filter(port => port.endsWith('/tcp'))
    .map(port => Number(port.slice(0, -'/tcp'.length)));

  if (ports.length !== 1 || ports[0] === undefined) {
    throw new Error(`The image ${accessibilityImage} exposes ${ports.length} TCP ports, the suite needs exactly one: ${ports.join(', ')}`);
  }

  return ports[0];
}

/**
 * Starts a desktop session whose browsers' trees AT-SPI reads, in the network of another container of the run (no network
 * interface is added: the session can start while pages exist), which publishes the port of the session's server. The
 * host's earlier session, left by a worker that ended without its teardown, is removed first: one server at a time answers
 * at the host's address. Resolves once Playwright's server listens.
 * @param runId - The run that owns the container
 * @param hostId - The container whose network the session shares
 */
export async function startAccessibilitySession(runId: string, hostId: string) {
  const docker = (await getContainerRuntimeClient()).container.dockerode;
  const earlier = await docker.listContainers({ all: true, filters: { label: [`${sessionLabel}=${hostId}`] } });

  await Promise.all(earlier.map(async info => await docker.getContainer(info.Id).remove({ force: true, v: true })));

  return await new GenericContainer(accessibilityImage)
    .withNetworkMode(`container:${hostId}`)
    .withLabels({ [runLabel]: runId, [sessionLabel]: hostId })
    .withCommand(['playwright-core', 'run-server', '--port', String(await accessibilityServerPort()), '--host', '0.0.0.0'])
    .withWaitStrategy(Wait.forLogMessage(/Listening on /))
    .withStartupTimeout(hangGuardMs)
    .start();
}

/**
 * A node as AT-SPI gives it, with its expanded state read from its states
 */
function withExpanded(node: AtSpiNode): AccessibleNode {
  const expandable = node.states.includes('expandable') || node.states.includes('expanded');

  return {
    ...node,
    expanded: expandable ? node.states.includes('expanded') : undefined,
    children: node.children.map(child => withExpanded(child))
  };
}

/**
 * The tree of the page of a session's browser, as AT-SPI gives it; undefined while the browser has not exposed the page
 */
export async function atSpiSnapshot(session: StartedTestContainer) {
  const result = await session.exec(['python3', '-I', '/opt/accessibility/snapshot.py', String(hangGuardMs)]);

  if (result.exitCode !== 0) {
    throw new Error(`The accessibility tree could not be read (${result.exitCode}): ${result.stderr}`);
  }

  const tree = JSON.parse(result.stdout) as AtSpiNode | null;

  return tree ? withExpanded(tree) : undefined;
}

/**
 * The tree of a page's document, as Chromium gives it through CDP: its ignored nodes left out, their children in their place
 * @param cdp - A session of the page
 */
export async function cdpSnapshot(cdp: CDPSession): Promise<AccessibleNode> {
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  const byId = new Map(nodes.map(node => [node.nodeId, node]));
  const build = (node: (typeof nodes)[number]): AccessibleNode[] => {
    const children = (node.childIds ?? []).flatMap((id) => {
      const child = byId.get(id);

      return child ? build(child) : [];
    });

    if (node.ignored) {
      return children;
    }

    const properties = new Map((node.properties ?? []).map(property => [property.name as string, property.value.value as unknown]));
    const expanded = properties.get('expanded');

    return [{
      role: String(node.role?.value ?? ''),
      name: String(node.name?.value ?? ''),
      expanded: typeof expanded === 'boolean' ? expanded : undefined,
      states: [...properties].filter(([, value]) => value === true).map(([name]) => name),
      children
    }];
  };
  const root = nodes.find(node => node.parentId === undefined);
  const [tree] = root ? build(root) : [];

  if (!tree) {
    throw new Error('Chromium gave no accessibility tree for the page');
  }

  return tree;
}

/**
 * The outermost nodes of a tree with a name: a match's descendants aren't searched (Blink gives a button's text a child
 * of the same name, which AT-SPI exposes as the button's text)
 */
export function named(tree: AccessibleNode | undefined, name: string): AccessibleNode[] {
  if (!tree) {
    return [];
  }

  return tree.name === name ? [tree] : tree.children.flatMap(child => named(child, name));
}
