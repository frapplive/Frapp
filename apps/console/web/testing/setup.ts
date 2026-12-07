import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// What a browser has and jsdom does not: scrolling the window (the router restores a page's scroll), and the live stream.
window.scrollTo = () => {};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
