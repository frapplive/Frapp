// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NARROW } from "../building/measured";
import { Porch } from "./porch";

let root: ReturnType<typeof createRoot>;
let width: number;
beforeEach(() => {
  width = 1440;
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === NARROW && width < 900,
  }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  document.body.innerHTML = "<div id='porch'></div>";
  root = createRoot(document.getElementById("porch")!);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const open = () => act(async () => root.render(<Porch />));
/** A step at a time, because each timer here starts after the one before it. */
async function wait(ms: number) {
  for (let left = ms; left >= 0; left -= 50)
    await act(async () => vi.advanceTimersByTime(Math.min(left, 50)));
}
const phone = () => document.querySelector("[role=img]")!.textContent;
const spoken = () => document.querySelectorAll("li[data-said] p").length;

describe("the chat in the doorway", () => {
  it("has an empty message box until everything is in, then you type back", async () => {
    await open();
    expect(spoken()).toBe(2);
    expect(phone()).toContain("Message # general");
    await wait(5_500);
    expect(spoken()).toBe(5);
    expect(phone()).toContain("Message # general");
    await wait(3_000);
    expect(phone()).toContain("yeah how many");
    expect(phone()).not.toContain("Message");
  });

  it("only waits for the last message on a phone", async () => {
    width = 390;
    await open();
    await wait(600);
    expect(spoken()).toBe(2);
    await wait(200);
    expect(spoken()).toBe(5);
  });

  it("goes by how wide the window is when the chat starts, not when the page opened", async () => {
    width = 820;
    await open();
    width = 1200;
    await wait(1_000);
    expect(spoken()).toBe(3);
  });

  it("shows all of it at once with reduced motion", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("reduced-motion"),
    }));
    await open();
    await wait(200);
    expect(spoken()).toBe(5);
    expect(phone()).toContain("yeah how many");
  });
});
