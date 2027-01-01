import type { StartedTestContainer } from 'testcontainers';
import { importMedia, setUpLibraries } from '../media/generate.ts';
import { media } from '../media/recipes.ts';
import { apiContext, completeWizard, type Server } from './jellyfin.ts';

/**
 * Each process makes its own request context with the token
 */
export interface Administrator {
  userId: string;
  token: string;
  /** The device the token belongs to */
  deviceId: string;
}

/**
 * Runs a server's startup wizard through the API and gives the server the run's media (the archive the global setup
 * wrote), in libraries it has scanned
 * @param server - A server just started
 */
export async function setUpServer(server: Server & { container: StartedTestContainer }, archive: string): Promise<Administrator> {
  const admin = await completeWizard(server.url);
  const api = await apiContext(server.url, admin.token, admin.deviceId);

  try {
    await importMedia(server.container, archive);
    await setUpLibraries(api, admin.userId, Object.values(media));
  } finally {
    await api.dispose();
  }

  return admin;
}
