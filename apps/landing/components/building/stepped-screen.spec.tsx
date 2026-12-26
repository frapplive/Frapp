// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bindPostHogAdapterForTests,
  createMemoryPostHogAdapter,
} from "../../lib/posthog/client";
import { LANDING_CTA_EVENT } from "../../lib/posthog/events";
import { MovieScreen } from "../events/movie-screen";
import { AttendanceRoom } from "../meetings/attendance-room";
import { DraftScreens } from "../meetings/draft-screens";

let root: ReturnType<typeof createRoot>;
let recorded: () => Record<string, unknown>[];
let still: boolean;
/** Jsdom can't scroll. */
const scrolled = vi.fn();
beforeEach(() => {
  vi.useFakeTimers();
  scrolled.mockClear();
  still = false;
  Element.prototype.scrollIntoView = scrolled;
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: still && query.includes("reduce"),
  }));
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
/** The laptop's screen comes first, and the phone's, where there is one, does the same. */
const button = () => document.querySelector("button")!;
const next = () => button().getAttribute("aria-label");
const press = () => act(async () => button().click());
/** What the screen shows, and what a screen reader says by itself. */
const shows = () =>
  document.querySelector("[role=img]")!.getAttribute("aria-label");
const said = () => document.querySelector("[role=status]")!.textContent;

describe.each([
  {
    screen: "taking attendance",
    room: <AttendanceRoom />,
    presses: ["Mark all 24 here"],
    byItself: 1,
    cta: "mark-attendance",
    ends: "The attendance list in Frapp, with 24 people marked here and 2 excused",
  },
  {
    screen: "checking the draft",
    room: <DraftScreens />,
    presses: ["Add someone", "Cole Hartman", "Post minutes"],
    byItself: 2,
    cta: "check-draft",
    ends: "The minutes posted, with three open tasks",
  },
  {
    screen: "making an event from a message",
    room: <MovieScreen />,
    presses: ["Make it an event", "Create event"],
    byItself: 1,
    cta: "make-event",
    ends: "Your message, with Event created and Movie night under it",
  },
])("$screen", ({ room, presses, byItself, cta, ends }) => {
  const all = [...presses, "Start over"];
  /** On the page and seen, which is when it starts playing. */
  async function show() {
    await act(async () => root.render(room));
    await wait(0);
  }

  it("plays as far as it goes by itself, and nothing is recorded or said", async () => {
    await show();
    await wait(2_500);
    expect(next()).toBe(all[0]);
    await wait(200);
    expect(next()).toBe(all[1]);
    await wait(60_000);
    expect(next()).toBe(all[byItself]);
    expect(said()).toBe("");
    expect(scrolled).not.toHaveBeenCalled();
    expect(recorded()).toEqual([]);
  });

  it("goes at your pace once you press, to its end and back to the start", async () => {
    await show();
    const first = button();
    first.focus();
    for (const name of all) {
      expect(next()).toBe(name);
      if (name === "Start over") expect(shows()).toBe(ends);
      await press();
      expect(said()).toBe(shows());
      expect(document.activeElement).toBe(first);
      await wait(60_000);
    }
    expect(next()).toBe(all[0]);
    expect(recorded()).toHaveLength(all.length);
    for (const pressed of recorded())
      expect(pressed).toMatchObject({ cta, surface: "scene" });
  });

  it("waits for you once the keyboard is on the button", async () => {
    await show();
    await act(async () => button().focus());
    await wait(60_000);
    expect(next()).toBe(all[0]);
    expect(recorded()).toEqual([]);
  });

  it("can still be pressed through with reduced motion", async () => {
    still = true;
    await show();
    for (let pressed = 0; pressed < byItself; pressed++) await wait(0);
    expect(next()).toBe(all[byItself]);
    for (const name of [...all.slice(byItself), ...all]) {
      expect(next()).toBe(name);
      await press();
    }
  });
});
