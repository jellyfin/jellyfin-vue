import {
  defineConfig,
  type PlaywrightTestConfig,
  type PlaywrightTestProject,
  type PlaywrightWorkerOptions
} from '@playwright/test';
import { getRandomPort } from 'get-port-please';
import playwrightProjects from './playwright-projects.json' with { type: 'json' };
import { defaultConfig } from './x18n.ts';

/**
 * The longest a test, or a step of the setup, may run. It only ends one that hangs: every wait ends on the event or
 * the state it waits for.
 */
export const hangGuardMs = 5 * 60 * 1000;

/**
 * The projects of the end-to-end tests, by Playwright's browser type: each engine, and Google Chrome besides
 * Playwright's own Chromium. A browser type Playwright adds fails the type check here.
 */
const engines = playwrightProjects satisfies Record<PlaywrightWorkerOptions['browserName'], PlaywrightTestProject[]>;

const projects: PlaywrightTestProject[] = Object.entries(engines).flatMap(([browserName, engineProjects]) =>
  engineProjects.map(project => ({
    ...project,
    use: { ...('use' in project && project.use), browserName: browserName as PlaywrightWorkerOptions['browserName'] }
  }))
);

const reporter: PlaywrightTestConfig['reporter'] = [
  [process.env.CI ? 'github' : 'list'],
  ['html', { open: 'never' }]
];

/**
 * UnoCSS's icon preset (`@unocss/preset-icons`, its `isVSCodeExtensionHostEnv`) takes a process whose
 * `VSCODE_ESM_ENTRYPOINT` is VS Code's extension host entry point for the extension host and loads no icon set there.
 * A process started by a VS Code extension inherits that variable, so the app would be built without its icons: it is
 * removed, and the app under test is built as the users get it
 */
delete process.env.VSCODE_ESM_ENTRYPOINT;

/**
 * The configuration of a project's end-to-end tests, in its `tests/e2e` folder: every test in every engine, no retries
 * (a flaky test is a defect to fix, never retried), in the language the app's strings are written in, against the
 * project's app at a random free port. The main process picks the port; the workers load this configuration again and
 * inherit it.
 * @param serve - The command that builds and serves the app at the given port
 * @param config - The project's own part of the configuration
 */
export async function defineE2EConfig(serve: (port: number) => string, config: PlaywrightTestConfig = {}) {
  process.env.E2E_APP_PORT ??= String(await getRandomPort('localhost'));

  const port = Number(process.env.E2E_APP_PORT);
  const url = `http://localhost:${port}`;

  return defineConfig({
    testDir: 'tests/e2e',
    fullyParallel: true,
    forbidOnly: Boolean(process.env.CI),
    retries: 0,
    timeout: hangGuardMs,
    expect: { timeout: hangGuardMs },
    reporter,
    webServer: { command: serve(port), url, timeout: hangGuardMs },
    use: { baseURL: url, locale: String(defaultConfig.sourceLocale), screenshot: 'only-on-failure' },
    projects
  }, config);
}

/**
 * The configuration of a project's benchmarks, in its `bench` folder: one `bench` project with its own command, never
 * part of a test run or the CI. A benchmark measures and reports figures; it asserts nothing.
 * @param config - The project's own part of the configuration
 */
export function defineBenchConfig(config: PlaywrightTestConfig = {}) {
  return defineConfig({
    testDir: 'bench',
    testMatch: '**/*.bench.ts',
    retries: 0,
    timeout: hangGuardMs,
    reporter,
    projects: [{ name: 'bench' }]
  }, config);
}
