// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bindPostHogAdapterForTests,
  createMemoryPostHogAdapter,
} from "../../lib/posthog/client";
import { LANDING_CTA_EVENT } from "../../lib/posthog/events";
import { NightGame } from "./night-game";

const SUGGESTIONS_URL = "https://app.example/suggestions";

let root: ReturnType<typeof createRoot>;
let recorded: () => Record<string, unknown>[];
beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const { adapter, calls } = createMemoryPostHogAdapter();
  bindPostHogAdapterForTests(adapter);
  recorded = () =>
    calls.flatMap((c) =>
      c.type === "capture" && c.event === LANDING_CTA_EVENT
        ? [{ ...c.properties }]
        : [],
    );
  document.body.innerHTML = "<div id='game'></div>";
  root = createRoot(document.getElementById("game")!);
  await act(async () =>
    root.render(<NightGame suggestionsUrl={SUGGESTIONS_URL} />),
  );
  // The stands are in view.
  await wait(0);
});
afterEach(async () => {
  await act(async () => root.unmount());
  bindPostHogAdapterForTests(null);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const wait = (ms: number) => act(async () => vi.advanceTimersByTime(ms));
const upvotes = () => [...document.querySelectorAll("button")];
const upvote = (title: string) =>
  upvotes().find((b) => b.getAttribute("aria-label")!.includes(title))!;
const press = (title: string) => act(async () => upvote(title).click());
const counts = () => upvotes().map((b) => Number(b.textContent));
const yours = () =>
  upvotes()
    .filter((b) => b.getAttribute("aria-pressed") === "true")
    .map((b) => b.getAttribute("aria-label"));
/** Who upvoted it, as the faces in its row. */
const faces = (title: string) =>
  [...upvote(title).closest("li")!.querySelectorAll("i")].map(
    (face) => face.textContent,
  );
/** How many people hold up a sign, on a laptop, a tablet and a phone. */
const signs = () => {
  const stands = document.querySelector<HTMLElement>("[data-up]")!;
  const up = stands.dataset.up!.split(" ");
  return [...stands.querySelectorAll("svg[viewBox]")].map(
    (drawing) =>
      [...drawing.querySelectorAll<SVGElement>("[data-cheer]")].filter((sign) =>
        up.includes(sign.dataset.cheer!),
      ).length,
  );
};
const NOBODY = [0, 0, 0];

describe("the scoreboard at the night game", () => {
  it("puts the first signs up by themselves when the visitor only looks", async () => {
    await wait(600);
    expect(signs()).toEqual(NOBODY);
    expect(counts()).toEqual([12, 9, 7, 4]);
    await wait(100);
    expect(signs()).toEqual([7, 5, 3]);
    expect(counts()).toEqual([13, 9, 7, 4]);
    expect(yours()).toEqual([]);
    expect(recorded()).toHaveLength(0);
  });

  it("adds the visitor's upvote, their face, and the signs of everyone who'd say the same", async () => {
    await press("intramurals");
    expect(yours()).toEqual(["Upvote Keep score for intramurals, 13 upvotes"]);
    expect(faces("intramurals")).toEqual(["MK", "TV", "GM", "+1"]);
    const first = signs();
    await press("playlist");
    expect(counts()).toEqual([13, 9, 8, 4]);
    expect(faces("playlist")).toEqual(["MK", "GM", "LA"]);
    signs().forEach((up, i) => expect(up).toBeGreaterThan(first[i]!));
  });

  it("puts them all down again when it's taken back", async () => {
    await press("packing list");
    const before = signs();
    await press("playlist");
    await press("playlist");
    expect(signs()).toEqual(before);
    expect(counts()).toEqual([12, 9, 7, 5]);
    expect(faces("playlist")).toEqual(["GM", "LA"]);
  });

  it("has somebody in the stands for every suggestion, on every size of screen", async () => {
    await wait(700);
    for (const button of upvotes()) {
      const before = signs();
      await act(async () => button.click());
      signs().forEach((up, i) => expect(up).toBeGreaterThan(before[i]!));
    }
  });

  it("never upvotes by itself once the visitor has focused one", async () => {
    await act(async () => upvote("playlist").focus());
    await wait(10_000);
    expect(signs()).toEqual(NOBODY);
    await press("playlist");
    await wait(10_000);
    expect(counts()).toEqual([12, 9, 8, 4]);
  });

  it("never does once they have pressed one either, which gives it no focus in Safari", async () => {
    await press("intramurals");
    expect(document.activeElement).toBe(document.body);
    await wait(10_000);
    expect(counts()).toEqual([13, 9, 7, 4]);
  });

  it("records each press, and never what it was for", async () => {
    await press("hang it up");
    await press("hang it up");
    expect(recorded()).toHaveLength(2);
    expect(recorded()[0]).toMatchObject({
      cta: "upvote-suggestion",
      surface: "scene",
    });
    expect(JSON.stringify(recorded())).not.toContain("hang it up");
  });

  it("leads to the board in the app", async () => {
    const link = document.querySelector("a")!;
    expect(link.textContent).toBe("New suggestion");
    expect(link.href).toBe(SUGGESTIONS_URL);
  });
});
