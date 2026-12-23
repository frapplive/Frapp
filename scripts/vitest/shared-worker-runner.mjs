/*
  Runs a suite's spec files in shared worker processes, each file starting as
  if it had a process to itself.

  Vitest's default gives every spec file its own process, and most of a run was
  then spent starting processes and loading jsdom and React again: 4 of every 5
  seconds in packages/hooks (#8796). With `isolate: false` a process keeps what
  it loaded from node_modules, and before each file this runner puts back the
  rest:

  - our own modules load again, and no `vi.mock` is left from another file;
  - the page is a new one, the last one closed with its listeners and storage;
  - no `setTimeout` or `setInterval` is left to go off in the middle of it;
  - globals and `process.env` are as the first file found them.

  What it can't put back is state inside a package from node_modules, which Node
  loads once per process. A package whose state a spec changes goes in the
  suite's `sharedWorker({ inline: [...] })`, which loads it again like our own
  modules. `npm test -- --isolate` runs a suite the old way: a spec that passes
  there and fails here is meeting what another file left.
*/
import { createRequire } from "node:module";
import { relative } from "node:path";
import { vi } from "vitest";
import { VitestTestRunner } from "vitest/runners";
import { page } from "./shared-worker-page.mjs";

const require = createRequire(import.meta.url);

/** What Vitest keeps between isolated files. */
const KEPT_MODULES = /\/vitest\/dist\/|vitest-virtual-\w+\/dist|@vitest\/dist/;
const REACT = /\/node_modules\/react\/index\.js$/;
const isVitestGlobal = (key) => String(key).startsWith("__vitest");

/** Globals (with no page open) and environment, as the first file found them. */
let start;
let currentFile;
let previousFile;

/** Every timer the current file started, itself or through a package. */
const timers = new Set();
const tracked = (setTimer) =>
  new Proxy(setTimer, {
    apply(target, self, args) {
      const timer = Reflect.apply(target, self, args);
      timers.add(timer);
      return timer;
    },
  });

function stopTimers() {
  for (const timer of timers) clearTimeout(timer);
  timers.clear();
}

function putBackGlobals() {
  for (const key of Reflect.ownKeys(globalThis))
    if (!(key in start.globals) && !isVitestGlobal(key))
      Reflect.deleteProperty(globalThis, key);
  for (const key of Reflect.ownKeys(start.globals)) {
    if (isVitestGlobal(key)) continue;
    const was = start.globals[key];
    const now = Object.getOwnPropertyDescriptor(globalThis, key);
    if (!now || now.value !== was.value || now.get !== was.get)
      Reflect.defineProperty(globalThis, key, was);
  }
}

function putBackEnvironment() {
  for (const name of Object.keys(process.env))
    if (!(name in start.env)) delete process.env[name];
  for (const [name, value] of Object.entries(start.env))
    if (process.env[name] !== value) process.env[name] = value;
}

/** What Vitest itself does between files when `isolate` is on. */
async function dropModules() {
  const mocker = globalThis.__vitest_mocker__;
  // A `vi.doMock` waits for the next import, which would be the next file's.
  await mocker.resolveMocks();
  mocker.reset();
  const { evaluatedModules } = globalThis.__vitest_worker__;
  for (const [path, module] of evaluatedModules.idToModuleMap) {
    if (KEPT_MODULES.test(path)) continue;
    module.promise = undefined;
    module.exports = undefined;
    module.evaluated = false;
    module.importers.clear();
  }
}

/**
 * A test that times out inside `act()` leaves React waiting for the rest of the
 * process, and nothing a later file renders is drawn. Those files fail with the
 * name of the one to fix, not with a page of missing elements.
 */
function assertReactIsIdle() {
  const react = Object.keys(require.cache).find((file) => REACT.test(file));
  const internals =
    require.cache[react]?.exports
      .__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  if (internals?.actQueue)
    throw new Error(
      `Not run: a test in ${previousFile} never finished its act(), and React draws nothing more in this process. Fix that one first.`,
    );
}

export default class SharedWorkerRunner extends VitestTestRunner {
  // Vitest calls this once a file and waits for it. It doesn't wait for
  // `onCollectStart`: a file could load before that had finished.
  async onBeforeCollect([path]) {
    currentFile = relative(this.config.root, path);
    if (!start) {
      globalThis.setTimeout = tracked(setTimeout);
      globalThis.setInterval = tracked(setInterval);
      page?.close();
      start = {
        globals: Object.getOwnPropertyDescriptors(globalThis),
        env: { ...process.env },
      };
    } else {
      vi.useRealTimers();
      stopTimers();
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      page?.close();
      putBackGlobals();
      putBackEnvironment();
      await dropModules();
    }
    await page?.open();
  }

  importFile(path, source) {
    // Here, not in onBeforeCollect: what this throws is the file's own failure.
    if (source === "collect") {
      assertReactIsIdle();
      previousFile = currentFile;
    }
    return super.importFile(path, source);
  }
}
