// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bindPostHogAdapterForTests,
  createMemoryPostHogAdapter,
} from "../../lib/posthog/client";
import { LANDING_CTA_EVENT } from "../../lib/posthog/events";
import { AttendanceRoom } from "./attendance-room";
import { DraftScreens } from "./draft-screens";

let root: ReturnType<typeof createRoot>;
let recorded: () => unknown[];
/** What the page scrolled to, as what it's called. jsdom can't scroll. */
let followed: (string | null)[];
beforeEach(() => {
  vi.useFakeTimers();
  followed = [];
  Element.prototype.scrollIntoView = function (this: Element) {
    followed.push(this.getAttribute("aria-label"));
  };
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const { adapter, calls } = createMemoryPostHogAdapter();
  bindPostHogAdapterForTests(adapter);
  recorded = () =>
    calls.flatMap((c) =>
      c.type === "capture" && c.event === LANDING_CTA_EVENT
        ? [c.properties?.cta]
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
/** Puts a room on the page and has it seen, which is when it starts playing. */
async function show(room: React.ReactNode) {
  await act(async () => root.render(room));
  await wait(0);
}
/** What can be pressed. The draft is on a monitor and on a phone, and a visitor only gets one of them. */
const buttons = () => [
  ...new Set(
    [...document.querySelectorAll("button")].map((b) =>
      b.getAttribute("aria-label"),
    ),
  ),
];
const press = (label: string) =>
  act(async () =>
    document
      .querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
      .click(),
  );
/** What a screen reader says by itself. */
const said = () =>
  [...document.querySelectorAll("[role=status]")]
    .map((s) => s.textContent)
    .filter(Boolean);
const screens = () => [
  ...new Set(
    [...document.querySelectorAll("[role=img]")].map((s) =>
      s.getAttribute("aria-label"),
    ),
  ),
];

describe("taking attendance", () => {
  const MARKED =
    "The attendance list in Frapp, with 24 people marked here and 2 excused";
  beforeEach(() => show(<AttendanceRoom />));

  it("marks everybody here by itself, and records nothing", async () => {
    expect(buttons()).toEqual(["Mark all 24 here"]);
    await wait(2_500);
    expect(screens()).not.toContain(MARKED);
    await wait(200);
    expect(screens()).toEqual([MARKED]);
    expect(buttons()).toEqual([]);
    expect(said()).toEqual([]);
    expect(recorded()).toEqual([]);
  });

  it("marks everybody at once when pressed", async () => {
    await press("Mark all 24 here");
    expect(screens()).toEqual([MARKED]);
    expect(said()).toEqual([MARKED]);
    expect(recorded()).toEqual(["mark-attendance"]);
  });
});

describe("checking the draft", () => {
  beforeEach(() => show(<DraftScreens />));

  it("assigns the last task by itself, and never posts", async () => {
    expect(buttons()).toEqual(["Add someone"]);
    await wait(2_700);
    expect(buttons()).toEqual(["Cole Hartman"]);
    await wait(2_200);
    expect(screens()).toEqual(["All three tasks assigned, not posted yet"]);
    await wait(60_000);
    expect(buttons()).toEqual(["Post minutes"]);
    expect(said()).toEqual([]);
    expect(followed).toEqual([]);
    expect(recorded()).toEqual([]);
  });

  it("keeps what's next on the page for somebody whose keyboard is on it", async () => {
    document.querySelector("button")!.focus();
    await wait(2_700);
    expect(followed).toEqual(["Cole Hartman"]);
  });

  it("goes at the visitor's pace once they press something", async () => {
    await press("Add someone");
    await wait(60_000);
    expect(buttons()).toEqual(["Cole Hartman"]);
    await press("Cole Hartman");
    expect(followed).toEqual(["Cole Hartman", "Post minutes"]);
    expect(said()).toEqual(["All three tasks assigned, not posted yet"]);
    await press("Post minutes");
    expect(screens()).toEqual(["The minutes posted, with three open tasks"]);
    expect(said()).toEqual(["The minutes posted, with three open tasks"]);
    expect(buttons()).toEqual([]);
    expect(recorded()).toEqual(["check-draft", "check-draft", "check-draft"]);
  });
});
