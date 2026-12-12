import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

import { installDialogShim } from "./render.js";

// What a browser has and jsdom does not: scrolling the window (the router restores a page's scroll), native modal dialogs, and the live stream.
window.scrollTo = () => {};
installDialogShim();

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
