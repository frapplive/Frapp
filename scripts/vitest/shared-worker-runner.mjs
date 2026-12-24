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
  - globals, JavaScript's own objects and prototypes, `process.env` and who
    hears of an unhandled error are as the first file found them.

  What it can't put back is state inside a package from node_modules, which Node
  loads once per process. A package whose state a spec changes goes in the
  suite's `sharedWorker({ inline: [...] })`, which loads it again like our own
  modules. `npm test -- --isolate` runs a suite the old way: a spec that passes
  there and fails here, or the reverse, is meeting what another file left.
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

/** How the first file found the process, with no page open. */
let start;
let currentFile;
let previousFile;
/** Why no later file can start clean, naming the file to fix. */
let stuck;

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

/** Every global, and what JavaScript and Node keep in one: `Array.prototype`. */
function builtIns() {
  const found = new Set([globalThis]);
  for (const key of Reflect.ownKeys(globalThis)) {
    // A getter's value is made when it's read, so it's left unread. `process`
    // is Vitest's to change; its environment and listeners are below.
    const { value } = Object.getOwnPropertyDescriptor(globalThis, key);
    if (Object(value) !== value || value === process) continue;
    if (isVitestGlobal(key)) continue;
    found.add(value);
    if (Object(value.prototype) === value.prototype) found.add(value.prototype);
  }
  return [...found];
}

const snapshot = () => ({
  objects: builtIns().map((object) => [
    object,
    Object.getOwnPropertyDescriptors(object),
  ]),
  env: { ...process.env },
  errorListeners: ERROR_EVENTS.flatMap((event) => process.rawListeners(event)),
});

function putBack(object, properties) {
  for (const key of Reflect.ownKeys(object)) {
    if (Object.hasOwn(properties, key)) continue;
    if (object === globalThis && isVitestGlobal(key)) continue;
    if (!Reflect.deleteProperty(object, key))
      stuck ??= `${previousFile} defined ${String(key)} so that it can't be taken away again. It needs \`configurable: true\``;
  }
  for (const key of Reflect.ownKeys(properties)) {
    if (object === globalThis && isVitestGlobal(key)) continue;
    const was = properties[key];
    const now = Object.getOwnPropertyDescriptor(object, key);
    if (!now || !Object.is(now.value, was.value) || now.get !== was.get)
      Reflect.defineProperty(object, key, was);
  }
}

function putBackEnvironment() {
  for (const name of Object.keys(process.env))
    if (!(name in start.env)) delete process.env[name];
  for (const [name, value] of Object.entries(start.env))
    if (process.env[name] !== value) process.env[name] = value;
}

/** A second listener on either, and Vitest takes the error for handled. */
const ERROR_EVENTS = ["uncaughtException", "unhandledRejection"];

function takeAwayErrorListeners() {
  for (const event of ERROR_EVENTS)
    for (const listener of process.rawListeners(event))
      if (!start.errorListeners.includes(listener))
        process.removeListener(event, listener);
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
    // Or a bare `vi.mock(path)` is given the last file's factory.
    if (module.meta && "mockedModule" in module.meta) module.meta = undefined;
  }
}

/**
 * A test that times out inside `act()` leaves React waiting for the rest of the
 * process, and nothing a later file renders is drawn.
 */
function findReactWaiting() {
  const react = Object.keys(require.cache).find((file) => REACT.test(file));
  const internals =
    require.cache[react]?.exports
      .__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  if (internals?.actQueue)
    stuck ??= `a test in ${previousFile} never finished its act(), and React draws nothing more in this process`;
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
      start = snapshot();
    } else {
      stopTimers();
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      page?.close();
      for (const [object, properties] of start.objects)
        putBack(object, properties);
      putBackEnvironment();
      takeAwayErrorListeners();
      await dropModules();
      findReactWaiting();
    }
    await page?.open();
    // Vitest looks once a process, when its timers are first asked for, which
    // ones there are to fake. Asked after a file that left a
    // `requestAnimationFrame` of its own, it faked one in every later file.
    vi.useRealTimers();
  }

  // An import still loading would run in the next file. One that never ends, such
  // as a mock that keeps a screen on its loading state, is left at that.
  async onAfterRunFiles() {
    super.onAfterRunFiles();
    vi.useRealTimers();
    const late = new Promise((resolve) => setTimeout(resolve, 5_000));
    await Promise.race([vi.dynamicImportSettled(), late]);
  }

  importFile(path, source) {
    // Here, not in onBeforeCollect: what this throws is the file's own failure.
    if (source === "collect") {
      if (stuck) throw new Error(`Not run: ${stuck}. Fix that one first.`);
      previousFile = currentFile;
    }
    return super.importFile(path, source);
  }
}
