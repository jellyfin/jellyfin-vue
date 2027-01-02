import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FullConfig } from '@playwright/test';
import { accessibilityServerPort, buildAccessibilityImage, needsAccessibilityImage } from './accessibility/tree.ts';
import { buildPulseImage, startPulse } from './audio/pulse.ts';
import { exportMedia, generateFiles } from './media/generate.ts';
import { media } from './media/recipes.ts';
import { apiContext, completeWizard, pullServerImage, saveRunLogs, startNetworkHost, startServer } from './server/jellyfin.ts';
import { setUpServer } from './server/prepare.ts';
import { handOver, type WorkerSetup } from './workers.ts';

/**
 * Linux setting that decides whether a new network link gets an IPv6 link-local address: 0 (the kernel's default)
 * gives it one, 1 gives it none.
 */
const addrGenModePath = '/proc/sys/net/ipv6/conf/default/addr_gen_mode';

/**
 * Warns, without failing the run, when new network links get an IPv6 link-local address: Chromium fails the requests
 * that wait for a connection with `net::ERR_NETWORK_CHANGED` whenever an address of the machine appears or goes, and
 * Firefox closes the connections idle for 5 seconds, so the containers that Docker starts (from this run or from any
 * other on the machine) make tests stall.
 *
 * @param path - The file with the setting
 */
export async function warnAboutNetworkLinks(path = addrGenModePath) {
  let mode: string | undefined;

  try {
    mode = (await readFile(path, 'utf8')).trim();
  } catch {
    // Not Linux, or the kernel has no IPv6: nothing to warn about
  }

  if (mode === '0') {
    console.warn('\nWarning: new network links get an IPv6 link-local address, and browsers fail requests when an address appears or goes (each container Docker starts adds a link), so tests can stall. Run `sudo sysctl -w net.ipv6.conf.default.addr_gen_mode=1` (lasts until reboot). See packages/e2e/README.md.\n');
  }
}

/**
 * Starts what the run needs in Docker: it generates the run's media once, with the server's own ffmpeg, into an
 * archive that every server of the run receives, and gives each worker a Jellyfin server of its own with that media
 * (no two tests share a server's state at the same time), a network for the containers it starts for tests and a
 * PulseAudio server. A run with an engine whose accessibility tree only AT-SPI exposes also gets the image of the tests'
 * accessibility sessions, whose port each worker's network publishes. Returns the teardown, which keeps each container's
 * output beside Playwright's results; testcontainers removes the containers when the run ends.
 *
 * Every container with a network of its own starts and stops here, while no browser exists: Docker's bridge network
 * connects each container through a network interface of its own, and Chromium fails every request still waiting for
 * a connection with `net::ERR_NETWORK_CHANGED` when an IP address of the machine is added or removed
 * (https://source.chromium.org/chromium/chromium/src/+/main:net/base/address_tracker_linux.cc, then
 * `TransportClientSocketPool::OnIPAddressChanged` in
 * https://source.chromium.org/chromium/chromium/src/+/main:net/socket/transport_client_socket_pool.cc). A server that a
 * worker starts for a test while pages exist runs in the network of a container started here instead (Docker's
 * `container:` network mode, https://docs.docker.com/engine/network/#container-networks), which adds no network
 * interface. An image is built here too: the RUN steps of a build run in containers on Docker's bridge network.
 */
export default async function globalSetup(config: FullConfig) {
  await warnAboutNetworkLinks();

  const runId = randomUUID();
  const logFolder = join(config.projects[0]?.outputDir ?? 'test-results', 'containers');
  const folder = await mkdtemp(join(tmpdir(), 'jellyfin-vue-e2e-'));
  const archive = join(folder, 'media.tar');
  const teardown = async () => {
    await saveRunLogs(runId, logFolder);
    await rm(folder, { recursive: true, force: true });
  };

  try {
    const accessibility = needsAccessibilityImage(config);

    await Promise.all([pullServerImage(), buildPulseImage(), ...(accessibility ? [buildAccessibilityImage()] : [])]);

    const accessibilityPort = accessibility ? await accessibilityServerPort() : undefined;
    const [source, started] = await Promise.all([
      startServer(runId),
      Promise.all(Array.from({ length: config.workers }, async () => await Promise.all([
        startServer(runId),
        startNetworkHost(runId, accessibilityPort),
        startPulse(runId)
      ])))
    ]);
    const admin = await completeWizard(source.url);
    const api = await apiContext(source.url, admin.token, admin.deviceId);

    try {
      await generateFiles(source.container, api, Object.values(media));
    } finally {
      await api.dispose();
    }

    await exportMedia(source.container, archive);
    await source.container.stop();

    const workers = await Promise.all(started.map(async ([server, testServerHost, pulse]): Promise<WorkerSetup> => ({
      server: { url: server.url, containerId: server.containerId, admin: await setUpServer(server, archive) },
      testServerHost,
      pulse
    })));

    handOver({ runId, archive, workers });
  } catch (error) {
    await teardown();

    throw error;
  }

  return teardown;
}
