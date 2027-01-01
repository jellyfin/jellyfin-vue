import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FullConfig } from '@playwright/test';
import { buildPulseImage, startPulse } from './audio/pulse.ts';
import { exportMedia, generateFiles } from './media/generate.ts';
import { media } from './media/recipes.ts';
import { apiContext, completeWizard, pullServerImage, saveRunLogs, startNetworkHost, startServer } from './server/jellyfin.ts';
import { setUpServer } from './server/prepare.ts';
import { handOver, type WorkerSetup } from './workers.ts';

/**
 * Starts what the run needs in Docker: it generates the run's media once, with the server's own ffmpeg, into an
 * archive that every server of the run receives, and gives each worker a Jellyfin server of its own with that media
 * (no two tests share a server's state at the same time), a network for the servers it starts for tests and a
 * PulseAudio server. Returns the teardown, which keeps each container's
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
 * interface.
 */
export default async function globalSetup(config: FullConfig) {
  const runId = randomUUID();
  const logFolder = join(config.projects[0]?.outputDir ?? 'test-results', 'containers');
  const folder = await mkdtemp(join(tmpdir(), 'jellyfin-vue-e2e-'));
  const archive = join(folder, 'media.tar');
  const teardown = async () => {
    await saveRunLogs(runId, logFolder);
    await rm(folder, { recursive: true, force: true });
  };

  try {
    await Promise.all([pullServerImage(), buildPulseImage()]);

    const [source, started] = await Promise.all([
      startServer(runId),
      Promise.all(Array.from({ length: config.workers }, async () => await Promise.all([startServer(runId), startNetworkHost(runId), startPulse(runId)])))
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
