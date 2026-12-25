// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import RouteError from "./error";

afterEach(() => {
  cleanup();
  delete window.__frappStarted;
});

// A new-tree page whose own layout threw lands here. Without this word it is
// reloaded under whoever reads it (`useStarted`).
it("says the app runs", () => {
  window.__frappStarted = vi.fn();
  render(<RouteError error={new Error("broke")} retry={() => {}} />);
  expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  expect(window.__frappStarted).toHaveBeenCalledTimes(1);
});
