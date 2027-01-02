import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { request, type APIRequestContext } from '@playwright/test';
import playwrightPackage from '@playwright/test/package.json' with { type: 'json' };
import type { AuthenticationResult } from '@jellyfin/sdk/lib/generated-client/models/authentication-result.js';
import type { PublicSystemInfo } from '@jellyfin/sdk/lib/generated-client/models/public-system-info.js';
import {
  GenericContainer,
  getContainerRuntimeClient,
  ImageName,
  Wait,
  type StartedTestContainer,
  type WaitStrategy
} from 'testcontainers';
import { hangGuardMs } from '@jellyfin-vue/configs/playwright';
import e2ePackage from '../../package.json' with { type: 'json' };
import { until } from '../wait.ts';

export const jellyfinImage = 'jellyfin/jellyfin:latest';

/**
 * The label every container of the suite carries, with the id of the run that created it as its value
 */
export const runLabel = 'org.jellyfin-vue.e2e.run';

/**
 * The label of a container that runs in the network namespace of another, with that container's id as its value
 */
const guestLabel = 'org.jellyfin-vue.e2e.network-of';

export interface Server {
  /** The same for the tests and the browsers */
  url: string;
  /** For the steps that run in the container */
  containerId: string;
}

/**
 * The server's single exposed TCP port, read from the image
 */
async function exposedPort() {
  const client = await getContainerRuntimeClient();
  const image = await client.image.inspect(ImageName.fromString(jellyfinImage));
  const ports = Object.keys(image.Config.ExposedPorts)
    .filter(port => port.endsWith('/tcp'))
    .map(port => Number(port.slice(0, -'/tcp'.length)));

  if (ports.length !== 1 || ports[0] === undefined) {
    throw new Error(`The image ${jellyfinImage} exposes ${ports.length} TCP ports, the suite needs exactly one: ${ports.join(', ')}`);
  }

  return ports[0];
}

/**
 * Whether an answer of `/System/Info/Public` says whether the startup wizard has completed (`StartupWizardCompleted`
 * as a boolean), as the server's answer once it is set up does
 */
function tellsWizardState(body: string) {
  try {
    return typeof (JSON.parse(body) as PublicSystemInfo).StartupWizardCompleted === 'boolean';
  } catch {
    return false;
  }
}

/**
 * Pulls the current Jellyfin image: the run's servers are always the current `latest`
 */
export async function pullServerImage() {
  const client = await getContainerRuntimeClient();

  await client.image.pull(ImageName.fromString(jellyfinImage), { force: true, platform: undefined });
}

/**
 * Starts a Jellyfin server whose startup wizard was not run, with a network of its own: only while no page of the run
 * exists (the global setup; see there why). Resolves once the server answers with its startup wizard state.
 * @param runId - The run that owns the container
 */
export async function startServer(runId: string): Promise<Server & { container: StartedTestContainer }> {
  const port = await exposedPort();
  const container = await new GenericContainer(jellyfinImage)
    .withExposedPorts(port)
    .withLabels({ [runLabel]: runId })
    .withWaitStrategy(Wait.forHttp('/System/Info/Public', port).forResponsePredicate(tellsWizardState))
    .withStartupTimeout(hangGuardMs)
    .start();

  return {
    url: `http://${container.getHost()}:${container.getMappedPort(port)}`,
    containerId: container.getId(),
    container
  };
}

/**
 * The wait for a server that runs in another container's network: testcontainers' own HTTP wait reads the ports the
 * started container publishes, and such a container publishes none (its host container publishes them)
 */
class ServerAnswers implements WaitStrategy {
  private timeout = hangGuardMs;

  private readonly url: string;

  public constructor(url: string) {
    this.url = url;
  }

  public async waitUntilReady() {
    const api = await request.newContext({ baseURL: this.url });

    try {
      await until(async () => {
        try {
          const response = await api.get('/System/Info/Public');

          return response.ok() && tellsWizardState(await response.text());
        } catch {
          // Nothing listens until the server has started
          return false;
        }
      }, `the server at ${this.url} answers`, this.timeout);
    } finally {
      await api.dispose();
    }
  }

  public withStartupTimeout(timeout: number) {
    this.timeout = timeout;

    return this;
  }

  public isStartupTimeoutSet() {
    return true;
  }

  public getStartupTimeout() {
    return this.timeout;
  }
}

/**
 * A container of the run that only holds a network, for the containers a worker starts while pages exist (a test's own
 * server, a test's accessibility session): it publishes their ports, and a container started in its network answers there
 */
export interface NetworkHost {
  containerId: string;
  /** The address at which a server started in its network answers */
  serverUrl: string;
  /** The address of Playwright's server of an accessibility session started in its network, when the run has the image */
  accessibilityEndpoint?: string;
}

/**
 * Starts a container that holds a network for the containers a worker starts while pages exist: the server's image,
 * sleeping, publishing the server's port and, when given, the port of an accessibility session's server. Only while no
 * page of the run exists (the global setup; see there why)
 * @param runId - The run that owns the container
 * @param accessibilityPort - The port of Playwright's server in an accessibility session, when the run has the image
 */
export async function startNetworkHost(runId: string, accessibilityPort?: number): Promise<NetworkHost> {
  const port = await exposedPort();
  const container = await new GenericContainer(jellyfinImage)
    .withEntrypoint(['sleep'])
    .withCommand(['infinity'])
    .withExposedPorts(port, ...(accessibilityPort === undefined ? [] : [accessibilityPort]))
    .withLabels({ [runLabel]: runId })
    .withWaitStrategy(Wait.forSuccessfulCommand('true'))
    .withStartupTimeout(hangGuardMs)
    .start();
  const host: NetworkHost = { containerId: container.getId(), serverUrl: `http://${container.getHost()}:${container.getMappedPort(port)}` };

  if (accessibilityPort !== undefined) {
    host.accessibilityEndpoint = `ws://${container.getHost()}:${container.getMappedPort(accessibilityPort)}/`;
  }

  return host;
}

/**
 * Starts a Jellyfin server whose startup wizard was not run in the network of another container of the run (Docker's
 * `container:` network mode), which adds no network interface to the machine: the server can start while pages
 * exist. The host's earlier guest, left by a worker that ended without its teardown, is removed first: one server at a
 * time answers at the host's address. Resolves once the server answers with its startup wizard state.
 * @param runId - The run that owns the container
 * @param host - The container whose network the server shares
 */
export async function startServerIn(runId: string, host: NetworkHost): Promise<Server & { container: StartedTestContainer }> {
  const docker = (await getContainerRuntimeClient()).container.dockerode;
  const earlier = await docker.listContainers({ all: true, filters: { label: [`${guestLabel}=${host.containerId}`] } });

  await Promise.all(earlier.map(async info => await docker.getContainer(info.Id).remove({ force: true, v: true })));

  const container = await new GenericContainer(jellyfinImage)
    .withNetworkMode(`container:${host.containerId}`)
    .withLabels({ [runLabel]: runId, [guestLabel]: host.containerId })
    .withWaitStrategy(new ServerAnswers(host.serverUrl))
    .withStartupTimeout(hangGuardMs)
    .start();

  return { url: host.serverUrl, containerId: container.getId(), container };
}

/**
 * The `Authorization` header of the suite's requests to Jellyfin
 * @param token - The access token, once signed in
 */
function authorization(deviceId: string, token?: string) {
  const fields = [
    `Client="${e2ePackage.name}"`,
    'Device="Playwright"',
    `DeviceId="${deviceId}"`,
    `Version="${playwrightPackage.version}"`,
    ...(token ? [`Token="${token}"`] : [])
  ];

  return `MediaBrowser ${fields.join(', ')}`;
}

/**
 * A request context for Jellyfin's API
 * @param deviceId - The device the token belongs to
 */
export async function apiContext(url: string, token?: string, deviceId: string = randomUUID()): Promise<APIRequestContext> {
  return await request.newContext({
    baseURL: url,
    extraHTTPHeaders: { Authorization: authorization(deviceId, token) }
  });
}

/**
 * Completes the server's startup wizard through its API (never through the app, whose wizard is a thing under test)
 * with a new administrator, and signs it in
 */
export async function completeWizard(url: string) {
  const name = `e2e-admin-${randomUUID()}`;
  const password = randomUUID();
  const deviceId = randomUUID();
  const api = await apiContext(url, undefined, deviceId);

  try {
    /*
     * Jellyfin creates its first user when it is asked for (its StartupController, GET /Startup/User); until then
     * POST /Startup/User answers 404
     */
    for (const step of [
      async () => api.get('/Startup/User'),
      async () => api.post('/Startup/User', { data: { Name: name, Password: password } }),
      async () => api.post('/Startup/Complete')
    ]) {
      const response = await step();

      if (!response.ok()) {
        throw new Error(`The startup wizard's ${response.url()} answered ${response.status()}: ${await response.text()}`);
      }
    }

    const auth = await api.post('/Users/AuthenticateByName', { data: { Username: name, Pw: password } });

    if (!auth.ok()) {
      throw new Error(`The new administrator could not sign in: ${auth.status()} ${await auth.text()}`);
    }

    const result = await auth.json() as AuthenticationResult;

    if (!result.AccessToken || !result.User?.Id) {
      throw new Error('The sign-in of the new administrator gave no token');
    }

    return { token: result.AccessToken, userId: result.User.Id, deviceId };
  } finally {
    await api.dispose();
  }
}

/**
 * Bytes of the header that precedes each chunk of a container's output: its stream, then the chunk's length
 */
const frameHeaderSize = 8;

/**
 * What a container wrote to its output, for the report of a run that failed. Docker frames the output of containers
 * without a terminal (an 8-byte header per chunk, with its stream and length), so it is demultiplexed into plain text
 */
export async function containerLog(containerId: string) {
  const client = await getContainerRuntimeClient();
  const container = client.container.dockerode.getContainer(containerId);
  const [log, info] = await Promise.all([
    container.logs({ stdout: true, stderr: true, timestamps: true }),
    container.inspect()
  ]);

  if (info.Config.Tty) {
    return log.toString('utf8');
  }

  const frames: Buffer[] = [];

  for (let offset = 0; offset + frameHeaderSize <= log.length;) {
    const end = offset + frameHeaderSize + log.readUInt32BE(offset + 4);

    frames.push(log.subarray(offset + frameHeaderSize, end));
    offset = end;
  }

  return Buffer.concat(frames).toString('utf8');
}

/**
 * Keeps the output of every container of a run, as `<container>.log` in a folder: testcontainers removes the
 * containers when the run ends
 * @param runId - The id of the run, the value of the run label on its containers
 */
export async function saveRunLogs(runId: string, logFolder: string) {
  const client = await getContainerRuntimeClient();
  const containers = await client.container.dockerode.listContainers({
    all: true,
    filters: { label: [`${runLabel}=${runId}`] }
  });

  await mkdir(logFolder, { recursive: true });
  await Promise.all(containers.map(async (info) => {
    await writeFile(join(logFolder, `${info.Id.slice(0, 12)}.log`), await containerLog(info.Id));
  }));
}
