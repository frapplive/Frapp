// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ShareButton } from "./share-button";

let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("navigator", { clipboard: { writeText: async () => {} } });
  vi.useFakeTimers();
  document.body.innerHTML = "<div></div>";
  root = createRoot(document.querySelector("div")!);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const said = () => document.querySelector("[role=status]")!.textContent;

async function copy() {
  await act(async () => root.render(<ShareButton surface="footer" />));
  await act(async () => document.querySelector("button")!.click());
  expect(said()).toBe("Link copied");
}

it("takes its words back after a moment", async () => {
  await copy();
  await act(async () => vi.advanceTimersByTime(2_000));
  expect(said()).toBe("");
  await act(async () => root.unmount());
});

it("leaves no timer behind when its page is left", async () => {
  await copy();
  await act(async () => root.unmount());
  expect(vi.getTimerCount()).toBe(0);
});
