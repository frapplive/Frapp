// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bindPostHogAdapterForTests,
  createMemoryPostHogAdapter,
} from "../../lib/posthog/client";
import { LANDING_CTA_EVENT } from "../../lib/posthog/events";
import { Kitchen } from "./kitchen";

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
  document.body.innerHTML = "<div id='kitchen'></div>";
  root = createRoot(document.getElementById("kitchen")!);
  await act(async () => root.render(<Kitchen />));
  // The poll is in view.
  await wait(0);
});
afterEach(async () => {
  await act(async () => root.unmount());
  bindPostHogAdapterForTests(null);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const wait = (ms: number) => act(async () => vi.advanceTimersByTime(ms));
const option = (name: string) =>
  document.querySelector<HTMLButtonElement>(
    `button[aria-label="Vote for ${name}"]`,
  )!;
const vote = (name: string) => act(async () => option(name).click());
const votedFor = () =>
  [...document.querySelectorAll("button")]
    .filter((b) => b.getAttribute("aria-pressed") === "true")
    .map((b) => b.getAttribute("aria-label"));
/** The poll on show, and the dish whose line you're in. */
const poll = () => document.querySelector<HTMLImageElement>("img[data-shown]")!;
const yourLine = () =>
  document.querySelector("li[data-voted] b")?.textContent ?? null;

describe("the poll in the kitchen", () => {
  it("gives breakfast the vote when the visitor only looks", async () => {
    expect(votedFor()).toEqual([]);
    expect(yourLine()).toBeNull();
    await wait(2_300);
    expect(votedFor()).toEqual([]);
    await wait(100);
    expect(votedFor()).toEqual(["Vote for breakfast for dinner"]);
    expect(poll().alt).toContain("breakfast for dinner, now 7 votes");
    expect(yourLine()).toBe("breakfast for dinner");
    expect(recorded()).toHaveLength(0);
  });

  it("keeps the visitor's own vote, and lets them change it", async () => {
    await vote("tacos");
    expect(poll().alt).toContain("tacos, now 5 votes");
    await wait(10_000);
    expect(votedFor()).toEqual(["Vote for tacos"]);
    expect(yourLine()).toBe("tacos");
    await vote("pasta");
    expect(votedFor()).toEqual(["Vote for pasta"]);
    expect(poll().alt).toContain("pasta, now 3 votes");
    expect(yourLine()).toBe("pasta");
  });

  it("waits for a visitor who got to one with the keyboard", async () => {
    await act(async () => option("tacos").focus());
    await wait(10_000);
    expect(votedFor()).toEqual([]);
  });

  it("records each press, and never what it was for", async () => {
    await vote("tacos");
    await vote("pasta");
    expect(recorded()).toHaveLength(2);
    expect(recorded()[0]).toMatchObject({ cta: "vote-poll", surface: "scene" });
    expect(JSON.stringify(recorded())).not.toMatch(/tacos|pasta/);
  });
});
