import { createReadStream, createWriteStream } from 'node:fs';
import { posix } from 'node:path';
import { pipeline } from 'node:stream/promises';
import type { APIRequestContext } from '@playwright/test';
import type { BaseItemDto } from '@jellyfin/sdk/lib/generated-client/models/base-item-dto.js';
import { BaseItemKind } from '@jellyfin/sdk/lib/generated-client/models/base-item-kind.js';
import type { BaseItemDtoQueryResult } from '@jellyfin/sdk/lib/generated-client/models/base-item-dto-query-result.js';
import type { EncodingOptions } from '@jellyfin/sdk/lib/generated-client/models/encoding-options.js';
import type { TaskInfo } from '@jellyfin/sdk/lib/generated-client/models/task-info.js';
import type { StartedTestContainer } from 'testcontainers';
import { until, json } from '../wait.ts';
import { libraries, type LibraryKey, type MediaCase, type MediaFile } from './recipes.ts';

/**
 * In the server's container, with one folder per library
 */
const mediaRoot = '/media';

/**
 * Where a file of a case lives inside the container
 */
export function containerPath(mediaCase: MediaCase, file: MediaFile) {
  return posix.join(mediaRoot, mediaCase.library, file.path);
}

/**
 * Runs a command in the container and fails with its output when it fails
 */
export async function run(container: StartedTestContainer, command: string[]) {
  const result = await container.exec(command);

  if (result.exitCode !== 0) {
    throw new Error(`${command.join(' ')} failed (${result.exitCode}): ${result.output}`);
  }

  return result.output;
}

/**
 * Generates the files of the cases inside the container, with the server's own ffmpeg
 * @param api - The administrator's API, which tells where the server's ffmpeg is
 */
export async function generateFiles(container: StartedTestContainer, api: APIRequestContext, cases: MediaCase[]) {
  const encoding = await json<EncodingOptions>(api.get('/System/Configuration/encoding'));
  const ffmpeg = encoding.EncoderAppPathDisplay ?? encoding.EncoderAppPath;

  if (!ffmpeg) {
    throw new Error('The server names no ffmpeg in its encoding configuration');
  }

  const folders = new Set(cases.flatMap(mediaCase => mediaCase.files.map(file => posix.dirname(containerPath(mediaCase, file)))));

  if (folders.size > 0) {
    await run(container, ['mkdir', '-p', ...folders]);
  }

  for (const mediaCase of cases) {
    for (const file of mediaCase.files) {
      await run(container, [ffmpeg, '-hide_banner', '-nostdin', '-loglevel', 'error', '-y',
        ...(file.inputs ?? []), ...file.args(containerPath(mediaCase, file))]);
    }
  }
}

/**
 * Whether every file of every case is an item with streams: a case with several files is one item with one source per
 * file, and a track of a library with albums is linked to its album's item
 */
function complete(items: BaseItemDto[], cases: MediaCase[]) {
  const sources = new Map(items.flatMap(item => (item.MediaSources ?? []).map(source => [source.Path, { item, source }])));
  const ids = new Set(items.map(item => item.Id));

  return cases.every((mediaCase) => {
    const found = mediaCase.files.map(file => sources.get(containerPath(mediaCase, file)));
    const first = found[0];
    const types: readonly BaseItemKind[] = libraries[mediaCase.library].types;

    return found.every(hit => hit?.source.MediaStreams?.length)
      && first !== undefined
      && (first.item.MediaSources?.length ?? 0) === mediaCase.files.length
      // The scan links a track to its album once it has made the album's item
      && (!types.includes(BaseItemKind.MusicAlbum) || Boolean(first.item.AlbumId && ids.has(first.item.AlbumId)));
  });
}

/**
 * The server's items of the media, with their sources and streams
 * @param api - The administrator's API
 * @param userId - The administrator's id, whose view of the libraries is listed
 */
export async function fetchItems(api: APIRequestContext, userId: string) {
  const result = await json<BaseItemDtoQueryResult>(api.get('/Items', {
    params: { userId, recursive: true, fields: 'Path,MediaSources,MediaStreams', enableImages: false }
  }));

  return result.Items ?? [];
}

/**
 * Writes the media folder of a container, as a tar archive, to a file
 */
export async function exportMedia(container: StartedTestContainer, file: string) {
  await pipeline(await container.copyArchiveFromContainer(mediaRoot), createWriteStream(file));
}

/**
 * Puts the media of an archive written by {@link exportMedia} into a container
 */
export async function importMedia(container: StartedTestContainer, file: string) {
  await container.copyArchiveToContainer(createReadStream(file), posix.dirname(mediaRoot));
}

/**
 * Creates the libraries of the cases' media (no metadata from the internet, no chapter or trickplay images, so a scan
 * takes seconds and names come from the folders) and waits until the server lists every file
 * @param api - The administrator's API
 * @param userId - The administrator's id, whose view of the libraries is checked
 * @param cases - The media cases, whose files the server's media folder holds
 */
export async function setUpLibraries(api: APIRequestContext, userId: string, cases: MediaCase[]) {
  const keys = new Set<LibraryKey>(cases.map(mediaCase => mediaCase.library));

  for (const key of keys) {
    const library = libraries[key];
    const response = await api.post('/Library/VirtualFolders', {
      params: { name: library.name, collectionType: library.collectionType, paths: posix.join(mediaRoot, key), refreshLibrary: true },
      data: {
        LibraryOptions: {
          Enabled: true,
          EnableRealtimeMonitor: false,
          SaveLocalMetadata: false,
          EnableEmbeddedTitles: false,
          EnableLUFSScan: false,
          EnableChapterImageExtraction: false,
          ExtractChapterImagesDuringLibraryScan: false,
          EnableTrickplayImageExtraction: false,
          ExtractTrickplayImagesDuringLibraryScan: false,
          TypeOptions: library.types.map(type => ({
            Type: type,
            MetadataFetchers: [],
            MetadataFetcherOrder: [],
            ImageFetchers: [],
            ImageFetcherOrder: []
          }))
        }
      }
    });

    if (!response.ok()) {
      throw new Error(`The library ${library.name} could not be created: ${response.status()} ${await response.text()}`);
    }
  }

  // While the scanner is idle and items are still missing, ask it to scan again
  await until(async () => {
    if (complete(await fetchItems(api, userId), cases)) {
      return true;
    }

    const tasks = await json<TaskInfo[]>(api.get('/ScheduledTasks', { params: { isHidden: false } }));

    if (tasks.find(task => task.Key === 'RefreshLibrary')?.State === 'Idle') {
      await api.post('/Library/Refresh');
    }

    return false;
  }, 'the server lists every media file');
}
