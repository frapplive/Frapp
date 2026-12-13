import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

import { resetOpens } from "../opens.js";
import { disposeRouters, installDialogShim } from "./render.js";

// What a browser has and jsdom does not: scrolling the window (the router restores a page's scroll), native modal dialogs, and the live stream.
window.scrollTo = () => {};
installDialogShim();

afterEach(() => {
  cleanup();
  // A router left running, or a frame asked for before the spec ended, would begin or measure an open in the next spec (#7805).
  disposeRouters();
  resetOpens();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
