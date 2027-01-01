/**
 * What the global setup started for the workers, handed to them through the environment they inherit
 */
import type { Pulse } from './audio/pulse.ts';
import type { NetworkHost } from './server/jellyfin.ts';
import type { Administrator } from './server/prepare.ts';

/**
 * What the global setup started for one worker (by its `parallelIndex`: a worker that replaces one that ended gets
 * the same)
 */
export interface WorkerSetup {
  server: { url: string; containerId: string; admin: Administrator };
  testServerHost: NetworkHost;
  pulse: Pulse;
}

interface RunSetup {
  runId: string;
  /** The media archive every server of the run receives */
  archive: string;
  workers: WorkerSetup[];
}

const variable = 'E2E_RUN_SETUP';

/**
 * Hands the run's setup to the workers, which start after the global setup
 */
export function handOver(setup: RunSetup) {
  process.env[variable] = JSON.stringify(setup);
}

/**
 * What the global setup left for the workers
 */
export function runSetup() {
  const value = process.env[variable];

  if (!value) {
    throw new Error(`${variable} is not set: the tests run through the package's Playwright configuration, whose global setup starts the servers`);
  }

  return JSON.parse(value) as RunSetup;
}

/**
 * What the global setup started for a worker
 * @param parallelIndex - The index Playwright gives the worker among the workers that run at once
 */
export function workerSetup(parallelIndex: number) {
  const setup = runSetup().workers[parallelIndex];

  if (!setup) {
    throw new Error(`The global setup started nothing for a worker of index ${parallelIndex}: it starts one set per configured worker`);
  }

  return setup;
}
