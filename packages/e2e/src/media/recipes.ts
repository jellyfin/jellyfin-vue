/**
 * The test media, as recipes: every file is generated inside the Jellyfin container with its own ffmpeg, so nothing is
 * downloaded and no media file is kept in git. A test finds its item by the recipe's path, never by an id (ids differ on
 * every server). The environment has no recipe: the tests that need media add theirs to `media`.
 */
import { hangGuardMs } from '@jellyfin-vue/configs/playwright';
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

/** A test picture: testsrc2, 25 frames per second */
const video = (size: string, duration: number) =>
  ['-f', 'lavfi', '-i', `testsrc2=size=${size}:rate=25:duration=${duration}`];

/** A tone, for the media that plays */
const tone = (duration: number) =>
  ['-f', 'lavfi', '-i', `sine=frequency=440:sample_rate=48000:duration=${duration}`];

/**
 * How many movies besides the two that play (the playable and the subtitled one, which come first by name) a library page
 * of the layout tests lists: 36 in all, below the page's first batch of items, and a full last row of cards in the windows
 * of the tests (3 cards per row at 390 px, 6 at 1280 px), so that the last card is the one at the bottom right, where the
 * mini player is. More than the window shows, so that a page scrolls far enough to put any card where a test needs it
 */
export const libraryMovieCount = 34;

/**
 * The genres of the library movies that have one, by their number: the server reads them from the files' tags, and lists
 * them in the library's genre view
 */
export const libraryMovieGenres: Partial<Record<number, string>> = { 1: 'Layout Comedy', 2: 'Layout Drama' };

/** A movie of the library page's filling: a second of picture, nothing to play */
const libraryMovie = (n: number): MediaCase => {
  const title = `Library Movie ${String(n).padStart(2, '0')} (2020)`;
  const genre = libraryMovieGenres[n];

  return {
    id: `library-movie-${n}`,
    library: 'movies',
    files: [{
      path: `${title}/${title}.mp4`,
      inputs: video('160x90', 1),
      args: out => ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast', ...(genre ? ['-metadata', `genre=${genre}`] : []), out]
    }]
  };
};

/** The artist and album of the music the tests play, and its number of tracks */
export const album = { artist: 'Layout Artist', title: 'Layout Album', tracks: 3 } as const;

/** A track of the album: a tone of 30 seconds, tagged as the server reads a track's artist, album and title */
const albumTrack = (n: number): MediaCase => {
  const title = `Layout Song ${n}`;

  return {
    id: `album-track-${n}`,
    library: 'music',
    files: [{
      path: `${album.artist}/${album.title}/${String(n).padStart(2, '0')} - ${title}.mp3`,
      inputs: tone(30),
      args: out => ['-c:a', 'libmp3lame', '-b:a', '128k',
        '-metadata', `title=${title}`, '-metadata', `artist=${album.artist}`, '-metadata', `album_artist=${album.artist}`,
        '-metadata', `album=${album.title}`, '-metadata', `track=${n}`, out]
    }]
  };
};

/**
 * The cues of the subtitled movie, as plain text: they last as long as the movie. ffmpeg reads them from a `data:` input
 * (the newlines are the text's own), so there is no file of them in git
 */
const cues = [
  '1', '00:00:00,000 --> 00:00:14,500', 'Layout cue one', '',
  '2', '00:00:15,000 --> 00:00:29,500', 'Layout cue two', ''
].map(line => `${line}\n`).join('');

/**
 * The ids of the media the tests use. Written out, as the spread of the numbered cases below only widens the type of
 * `media` to its two named cases
 */
export type MediaId = 'playable' | 'subtitled' | `album-track-${number}` | `library-movie-${number}`;

/** The length of the movie that plays, in seconds: the longest a test may run */
const playableSeconds = hangGuardMs / 1000;

export const media: Record<MediaId, MediaCase> = {
  /**
   * A movie that plays: a picture and a tone, as long as the longest a test may run (a test that plays it on a loaded
   * machine must not see it end and its player go away)
   */
  playable: {
    id: 'playable',
    library: 'movies',
    files: [{
      path: 'Layout Playable (2020)/Layout Playable (2020).mp4',
      inputs: [...video('640x360', playableSeconds), ...tone(playableSeconds)],
      args: out => ['-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-preset', 'veryfast',
        '-g', '50', '-b:v', '800k', '-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-movflags', '+faststart', out]
    }]
  },
  /**
   * A movie that plays, with an English subtitle file next to it, written by the same ffmpeg command that writes the
   * movie (the server lists an external subtitle file next to a movie as one of its subtitle tracks)
   */
  subtitled: {
    id: 'subtitled',
    library: 'movies',
    files: [{
      path: 'Layout Subtitled (2020)/Layout Subtitled (2020).mp4',
      inputs: [...video('640x360', 30), ...tone(30), '-f', 'srt', '-i', `data:text/plain,${cues}`],
      args: out => ['-map', '2:s', '-c:s', 'srt', out.replace(/\.mp4$/, '.en.srt'),
        '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-preset', 'veryfast',
        '-g', '50', '-b:v', '800k', '-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-movflags', '+faststart', out]
    }]
  },
  ...Object.fromEntries(Array.from({ length: album.tracks }, (_, index) => [`album-track-${index + 1}`, albumTrack(index + 1)])) as
  Record<`album-track-${number}`, MediaCase>,
  ...Object.fromEntries(Array.from({ length: libraryMovieCount }, (_, index) => [`library-movie-${index + 1}`, libraryMovie(index + 1)])) as
  Record<`library-movie-${number}`, MediaCase>
};
