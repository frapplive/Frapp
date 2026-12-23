/*
  Loaded with `--import` as a shared worker process starts, before Vitest opens
  its page: lets `shared-worker-runner.mjs` give each spec file a new one.
  Vitest opens one page per process and keeps the way to close it to itself.
*/
import { builtinEnvironments } from "vitest/runtime";

const { jsdom } = builtinEnvironments;
const openPage = jsdom.setup;
// Vitest wraps these for a page and leaves its wrappers behind when it closes,
// so a second page would wrap a wrapper.
const { Request, URL } = globalThis;

/** The open page. A process whose files need none has none. */
export let page;

jsdom.setup = async (global, options) => {
  let current;
  page = {
    close() {
      current.teardown(global);
      Object.assign(global, { Request, URL });
    },
    async open() {
      current = await openPage(global, options);
    },
  };
  await page.open();
  return { teardown: () => page.close() };
};
