// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FRAPP_ERROR_WORDS } from "@repo/validation";
import { FrappError } from "./frapp-error";

afterEach(() => {
  cleanup();
  delete window.__frappStarted;
});

// It can stand in place of the root that says the app runs. Without its own
// word the page is reloaded under whoever reads it (`useStarted`).
it.each([true, false])("says the app runs, in the shell: %s", (inShell) => {
  window.__frappStarted = vi.fn();
  render(
    <FrappError
      error={new Error("broke")}
      retry={() => {}}
      inShell={inShell}
    />,
  );
  expect(screen.getByText(FRAPP_ERROR_WORDS.broke)).toBeTruthy();
  expect(window.__frappStarted).toHaveBeenCalledTimes(1);
});
