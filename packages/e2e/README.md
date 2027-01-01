The shared part of the end-to-end tests: Jellyfin and PulseAudio in Docker, the test media and the fixtures of
[Playwright Test](https://playwright.dev/docs/intro). Each project runs its own tests.

## Requirements

Node.js (the version in the root `package.json`), git and Docker. The browsers, from the root of the repository:

```sh
pnpm --filter @jellyfin-vue/e2e exec playwright install --with-deps chromium chrome firefox webkit
```

## Running the tests

From the root of the repository, in every browser or in one:

```sh
pnpm e2e
pnpm e2e --project firefox
```

## Writing a test

A project's tests live in its `tests/e2e` folder and get their fixtures from this package:

```ts
import { expect, test } from '@jellyfin-vue/e2e/fixtures';
```

## Media

A test that needs media adds its recipe to `src/media/recipes.ts`: every run generates the files with the server's
ffmpeg, so no media file is kept in git.

## Cleaning up

testcontainers removes a run's containers when the run ends, also when it is interrupted, and keeps the images. To
remove the images too:

```sh
pnpm clean
```

## Benchmarks

A project's benchmarks live in its `bench` folder:

```sh
pnpm bench
```

## Additional notes

At some point there might be some tests that start to fail after
a dependency or a browser has been updated: these checks for workarounds that
can be removed once the upstream issue/bug is fixed (alongside the test itself)
