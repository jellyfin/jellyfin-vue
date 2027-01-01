/**
 * The test media, as recipes: every file is generated inside the Jellyfin container with its own ffmpeg, so nothing is
 * downloaded and no media file is kept in git. A test finds its item by the recipe's path, never by an id (ids differ on
 * every server). The environment has no recipe: the tests that need media add theirs to `media`.
 */
import { BaseItemKind } from '@jellyfin/sdk/lib/generated-client/models/base-item-kind.js';
import { CollectionTypeOptions } from '@jellyfin/sdk/lib/generated-client/models/collection-type-options.js';

/**
 * The libraries of the media: their folders under the media root, and the item types they hold
 */
export const libraries = {
  movies: { name: 'Movies', collectionType: CollectionTypeOptions.Movies, types: [BaseItemKind.Movie] },
  music: {
    name: 'Music',
    collectionType: CollectionTypeOptions.Music,
    types: [BaseItemKind.MusicArtist, BaseItemKind.MusicAlbum, BaseItemKind.Audio]
  }
} as const;

export type LibraryKey = keyof typeof libraries;

export interface MediaFile {
  /** The file's path under its library's folder */
  path: string;
  /** The ffmpeg inputs */
  inputs?: string[];
  /** The ffmpeg output arguments for the output file */
  args: (out: string) => string[];
}

export interface MediaCase {
  /** The case, as the tests name it */
  id: string;
  library: LibraryKey;
  files: MediaFile[];
}

export const media = {} satisfies Record<string, MediaCase>;

export type MediaId = keyof typeof media;
