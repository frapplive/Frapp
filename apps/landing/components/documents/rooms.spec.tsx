// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bindPostHogAdapterForTests,
  createMemoryPostHogAdapter,
} from "../../lib/posthog/client";
import { LANDING_CTA_EVENT } from "../../lib/posthog/events";
import { CorkBoard } from "./cork-board";
import { KeysRoom } from "./keys-room";
import { MinutesRoom } from "./minutes-room";

let root: ReturnType<typeof createRoot>;
let recorded: () => Record<string, unknown>[];
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // jsdom has nothing to scroll.
  Element.prototype.scrollIntoView = vi.fn();
  const { adapter, calls } = createMemoryPostHogAdapter();
  bindPostHogAdapterForTests(adapter);
  recorded = () =>
    calls.flatMap((c) =>
      c.type === "capture" && c.event === LANDING_CTA_EVENT
        ? [{ ...c.properties }]
        : [],
    );
  document.body.innerHTML = "<div id='room'></div>";
  root = createRoot(document.getElementById("room")!);
});
afterEach(async () => {
  await act(async () => root.unmount());
  bindPostHogAdapterForTests(null);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const wait = (ms: number) => act(async () => vi.advanceTimersByTime(ms));
/** Somebody comes to a room, and it's in view. */
const enter = async (room: React.ReactNode) => {
  await act(async () => root.render(room));
  await wait(0);
};
const button = (name: string) =>
  [...document.querySelectorAll("button")].find((b) =>
    [b.textContent, b.getAttribute("aria-label")].includes(name),
  );
const press = (name: string) => act(async () => button(name)!.click());
const focus = (name: string) => act(async () => button(name)!.focus());

describe("the cabinet with a drawer for each folder", () => {
  const open = () =>
    document.querySelector("button[aria-pressed=true]")!.textContent;
  const access = () =>
    document.querySelector<HTMLImageElement>("img[data-shown]")!.alt;

  it("opens the second drawer when the visitor only looks", async () => {
    await enter(<KeysRoom />);
    await wait(2_500);
    expect(open()).toBe("Budget");
    expect(access()).toContain("new members have no access");
    await wait(100);
    expect(open()).toBe("Recruitment");
    expect(access()).toContain("members can view it");
    expect(recorded()).toHaveLength(0);
  });

  it("leaves the drawers to a visitor who opened one", async () => {
    await enter(<KeysRoom />);
    await press("Bylaws");
    await wait(10_000);
    expect(open()).toBe("Bylaws");
    expect(access()).toContain("everyone else can view it");
    expect(recorded()).toMatchObject([
      { cta: "open-drawer", surface: "scene" },
    ]);
    expect(JSON.stringify(recorded())).not.toContain("Bylaws");
  });

  it("leaves them to a visitor who got to one with the keyboard", async () => {
    await enter(<KeysRoom />);
    await focus("Budget");
    await wait(10_000);
    expect(open()).toBe("Budget");
  });
});

describe("the minutes going to Documents", () => {
  const folder = () =>
    document.querySelector("[data-pipe=folder]")!.getAttribute("aria-label");
  const folderHas = (part: unknown) =>
    document.querySelector("[data-pipe=folder]")!.contains(part as Element);

  it("posts them when the visitor only looks", async () => {
    await enter(<MinutesRoom />);
    await wait(2_200);
    expect(button("Post minutes")).toBeDefined();
    await wait(100);
    expect(button("Post minutes")).toBeUndefined();
    expect(folder()).toContain("November 15");
    expect(recorded()).toHaveLength(0);
  });

  it("posts them on a press, and starts over from the same button", async () => {
    await enter(<MinutesRoom />);
    expect(folder()).not.toContain("November 15");
    const post = button("Post minutes")!;
    await focus("Post minutes");
    await press("Post minutes");
    expect(folder()).toContain("November 15");
    expect(button("Start over")).toBe(post);
    await press("Start over");
    expect(button("Post minutes")).toBe(post);
    expect(document.activeElement).toBe(post);
    await wait(10_000);
    expect(folder()).not.toContain("November 15");
    expect(recorded().map(({ cta }) => cta)).toEqual([
      "post-minutes",
      "post-minutes",
    ]);
  });

  it("shows the folder after a press, and the button again after starting over", async () => {
    await enter(<MinutesRoom />);
    const scrolled = vi.mocked(Element.prototype.scrollIntoView);
    const post = button("Post minutes")!;
    await press("Post minutes");
    expect(scrolled.mock.contexts).toHaveLength(1);
    expect(folderHas(scrolled.mock.contexts[0])).toBe(true);
    await press("Start over");
    expect(scrolled.mock.contexts).toHaveLength(2);
    expect(scrolled.mock.contexts[1]).toBe(post);
  });
});

describe("the old message on the cork board", () => {
  const bylaws = () =>
    document.querySelector("[data-pipe=bylaws]")!.getAttribute("aria-label");

  it("gets the newest bylaws pinned over the old ones", async () => {
    await enter(<CorkBoard />);
    await wait(600);
    expect(bylaws()).toBe("The bylaws as of September 1, 2026");
    await wait(100);
    expect(bylaws()).toContain("November 15, 2026, pinned over");
    expect(recorded()).toHaveLength(0);
  });

  it("opens them from its link", async () => {
    await enter(<CorkBoard />);
    await press("Open the bylaws");
    expect(bylaws()).toContain("November 15, 2026, pinned over");
    expect(document.querySelector("[role=status]")!.textContent).toBe(
      "Bylaws, as of November 15, 2026",
    );
    expect(recorded()).toMatchObject([{ cta: "open-link", surface: "scene" }]);
  });

  it("lifts them each time the link is pressed after that", async () => {
    // jsdom has no animations.
    const lift = (Element.prototype.animate = vi.fn());
    await enter(<CorkBoard />);
    await press("Open the bylaws");
    expect(lift).not.toHaveBeenCalled();
    await press("Open the bylaws");
    await press("Open the bylaws");
    expect(lift).toHaveBeenCalledTimes(2);
  });
});
