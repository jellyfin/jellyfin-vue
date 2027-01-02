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

### Network links and IPv6 (Linux)

Each container Docker starts adds a network link to the network where the browsers run, and the kernel gives it an IPv6
link-local address. Chromium fails every request still waiting for a connection with `ERR_NETWORK_CHANGED` when an
address of the machine appears or goes, and Firefox closes the connections that get no traffic for 5 seconds, so tests
stall or fail while containers start or stop (for example, another run on the same machine). Links without an address
are no network change for them, so the setting below is needed:

```sh
sudo sysctl -w net.ipv6.conf.default.addr_gen_mode=1
```

It lasts until the machine reboots. The devcontainer and the CI workflow set it already, and the global setup prints
a warning, without failing the run, when it is 0.

## Writing a test

A project's tests live in its `tests/e2e` folder and get their fixtures from this package:

```ts
import { expect, test } from '@jellyfin-vue/e2e/fixtures';
```

## Reading an engine's accessibility tree

A test that checks what an engine gives assistive technologies takes the `accessibility` fixture: a blank page and
`snapshot()`, the tree of the page's document as the engine exposes it, whose nodes `named()` from
`@jellyfin-vue/e2e/accessibility` finds by their accessible names. Chromium's tree is read through CDP. Firefox's and
WebKit's trees are only exposed through AT-SPI: the test's browser runs, headed, in a desktop session in Docker that starts
for the test (`src/accessibility`), and a run with Firefox or WebKit builds that image once and keeps it. The page is for
minimal pages (`setContent`): the session's browser reaches no server of the run.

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
