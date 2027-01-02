/**
 * `pnpm clean`: removes the images a run pulls and builds, testcontainers' reaper's among them. A run keeps them, so the
 * next one starts without downloading them again; testcontainers removes a run's containers, the reaper's too, when the
 * run ends. An image a container still uses is kept.
 */
import { getContainerRuntimeClient } from 'testcontainers';
import { getReaperImage } from 'testcontainers/build/reaper/reaper.js';
import { accessibilityImages } from './accessibility/tree.ts';
import { pulseImages } from './audio/pulse.ts';
import { jellyfinImage } from './server/jellyfin.ts';

const docker = (await getContainerRuntimeClient()).container.dockerode;

for (const image of [...pulseImages, ...await accessibilityImages(), jellyfinImage, getReaperImage()]) {
  try {
    await docker.getImage(image).remove();
    console.log(`Removed the image ${image}`);
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode;

    if (status === 404) {
      continue;
    }

    // Docker answers 409 while a container, the suite's or not, still uses the image
    if (status === 409) {
      console.log(`Kept the image ${image}: a container uses it`);
      continue;
    }

    console.error(`The image ${image} was not removed: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}
