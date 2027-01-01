import { readFileSync } from 'node:fs';
import { GenericContainer, Wait } from 'testcontainers';
import { runLabel } from '../server/jellyfin.ts';

const dockerfile = new URL('Dockerfile', import.meta.url);

const pulseImage = 'jellyfin-vue-e2e-pulseaudio';

/**
 * The image the suite builds for PulseAudio, and the image it is built from (the Dockerfile's `FROM`)
 */
export const pulseImages = [
  pulseImage,
  ...readFileSync(dockerfile, 'utf8').split('\n')
    .filter(line => line.startsWith('FROM '))
    .map(line => line.slice('FROM '.length).trim())
];

/** PulseAudio's default port for its native protocol, which the browsers play to */
const nativePort = 4713;

/**
 * A PulseAudio server of a worker: its only output is a null sink
 */
export interface Pulse {
  containerId: string;
  /** The `PULSE_SERVER` of the browser that plays to it */
  server: string;
}

/**
 * Builds the PulseAudio image, or finds it built (Docker's build cache), and keeps it
 */
export async function buildPulseImage() {
  return await GenericContainer.fromDockerfile(new URL('.', dockerfile).pathname).build(pulseImage, { deleteOnExit: false });
}

/**
 * Starts a PulseAudio server for a worker, from the image {@link buildPulseImage} built. Only while no page of the run
 * exists (the global setup; see there why)
 * @param runId - The run that owns the container
 */
export async function startPulse(runId: string): Promise<Pulse> {
  const container = await new GenericContainer(pulseImage)
    .withCommand([
      '--daemonize=no', '--exit-idle-time=-1', '--disallow-exit', '-n', '--log-target=stderr',
      `--load=module-native-protocol-tcp port=${nativePort} auth-anonymous=1`,
      '--load=module-null-sink sink_name=out',
      '--load=module-always-sink'
    ])
    .withExposedPorts(nativePort)
    .withLabels({ [runLabel]: runId })
    .withWaitStrategy(Wait.forListeningPorts())
    .start();
  const host = container.getHost();

  return {
    containerId: container.getId(),
    server: `tcp:${host}:${container.getMappedPort(nativePort)}`
  };
}
