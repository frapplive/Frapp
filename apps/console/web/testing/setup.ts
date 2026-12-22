import { cleanup, configure } from "@testing-library/react";
import { afterEach, vi } from "vitest";

import { resetOpens } from "../opens.js";
import { disposeRouters, installDialogShim } from "./render.js";

// What a browser has and jsdom does not: scrolling the window (the router restores a page's scroll), native modal dialogs, and the live stream.
window.scrollTo = () => {};
installDialogShim();

// waitFor and findBy give up after 1 s by default. The console's specs share a CI job that runs for many minutes
// under load, where a read that lands in 50 ms here can take longer than that, so a passing spec failed at random
// (#7701, #8201). A spec that passes waits no longer; only one that would fail waits up to 5 s before it does.
// The page specs also run apart from the server specs, whose in-process Postgres starved them (vitest.config.ts).
configure({ asyncUtilTimeout: 5_000 });

afterEach(() => {
  cleanup();
  // A router left running, or a frame asked for before the spec ended, would begin or measure an open in the next spec (#7805).
  disposeRouters();
  resetOpens();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
