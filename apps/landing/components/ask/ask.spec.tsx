// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bindPostHogAdapterForTests,
  createMemoryPostHogAdapter,
} from "../../lib/posthog/client";
import { LANDING_CTA_EVENT } from "../../lib/posthog/events";
import { NARROW } from "../building/measured";
import { Bonfire } from "./bonfire";
import { BowlingAlley } from "./bowling-alley";
import { Gallery } from "./gallery";
import { PlugItIn } from "./plug-it-in";
import { Vault } from "./vault";

let root: ReturnType<typeof createRoot>;
let recorded: () => unknown[];
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const { adapter, calls } = createMemoryPostHogAdapter();
  bindPostHogAdapterForTests(adapter);
  recorded = () =>
    calls.flatMap((c) =>
      c.type === "capture" && c.event === LANDING_CTA_EVENT
        ? [c.properties?.cta]
        : [],
    );
  Element.prototype.scrollIntoView = vi.fn();
  document.body.innerHTML = "<div id='scene'></div>";
  root = createRoot(document.getElementById("scene")!);
});
afterEach(async () => {
  await act(async () => root.unmount());
  bindPostHogAdapterForTests(null);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const wait = (ms: number) => act(async () => vi.advanceTimersByTime(ms));
/** A scene that somebody has in view. */
async function show(scene: React.ReactNode) {
  await act(async () => root.render(scene));
  await wait(0);
}
/** Lets the visitor scroll: from now on `look` says how much of a scene they see. */
function withScrolling() {
  let look: (share: number) => void = () => {};
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(seen: (entries: { intersectionRatio: number }[]) => void) {
        look = (share) => seen([{ intersectionRatio: share }]);
      }
      observe() {}
      disconnect() {}
    },
  );
  return (share: number) => act(async () => look(share));
}
/** Pulls the window to the phone layout, or back out. */
const makeNarrow = (narrow: boolean) =>
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: narrow && query === NARROW,
  }));
const nameOf = (b: Element) => b.getAttribute("aria-label") ?? b.textContent!;
const buttons = () => [...document.querySelectorAll("button")];
const press = (name: string) =>
  act(async () =>
    buttons()
      .find((b) => nameOf(b).includes(name))!
      .click(),
  );
const pressed = () => [
  ...new Set(
    buttons()
      .filter((b) => b.getAttribute("aria-pressed") === "true")
      .map(nameOf),
  ),
];
/** The sources in the answer with their lamps on, when it's not all of them. */
const lit = () =>
  buttons()
    .filter((b) => b.hasAttribute("data-lit"))
    .map(nameOf);
/** What a screen reader is told about the last press. */
const said = () => document.querySelector("[role=status]")!.textContent;

describe("the switchboard", () => {
  it("asks the question that's pressed, and answers it", async () => {
    await show(<PlugItIn />);
    expect(said()).toBe("");
    await press("what do i have due");
    expect(pressed()).toEqual(["what do i have due"]);
    expect(said()).toContain("what do i have due");
    expect(said()).toContain("sign the retreat waiver Sunday");
    expect(recorded()).toEqual(["ask-question"]);
  });

  it("moves a phone just far enough to show the answer, and a laptop not at all", async () => {
    const scrollBy = vi.fn();
    vi.stubGlobal("scrollBy", scrollBy);
    vi.stubGlobal("innerHeight", 700);
    await show(<PlugItIn />);
    const phone = document.querySelector("[data-pipe=phone]")!;
    const below = (top: number) =>
      vi
        .spyOn(phone, "getBoundingClientRect")
        .mockReturnValue({ top, height: 800 } as DOMRect);
    below(600);
    await press("what do i have due");
    expect(scrollBy).not.toHaveBeenCalled();
    makeNarrow(true);
    await press("what do i have due");
    expect(scrollBy).toHaveBeenCalledTimes(1);
    const { top } = scrollBy.mock.calls[0]![0];
    expect(top).toBeGreaterThan(0);
    // Once it has moved, the answer is in view, and it stays where it is.
    below(600 - top);
    await press("what do i have due");
    expect(scrollBy).toHaveBeenCalledTimes(1);
  });
});

describe("the gallery", () => {
  const SOURCES = ["Show source 1", "Show source 2", "Show source 3"];
  const only = (source: string) => [expect.stringContaining(source)];

  it("lights one source after the other, and then all of them", async () => {
    await show(<Gallery />);
    await wait(690);
    expect(lit()).toEqual([]);
    await wait(10);
    for (const source of SOURCES) {
      await wait(0);
      expect(lit()).toEqual(only(source));
      expect(pressed()).toEqual([]);
      await wait(1150);
    }
    expect(lit()).toEqual([]);
    expect(recorded()).toEqual([]);
  });

  it("has all of them lit after the window was narrow for a while", async () => {
    await show(<Gallery />);
    await wait(700);
    await wait(0);
    expect(lit()).toEqual(only("Show source 1"));
    makeNarrow(true);
    await wait(10_000);
    makeNarrow(false);
    await wait(10_000);
    expect(lit()).toEqual([]);
  });

  it("stays on the one that's pressed, until it's pressed again", async () => {
    await show(<Gallery />);
    await press("Show source 2");
    await wait(10_000);
    expect(pressed()).toEqual([expect.stringContaining("Quinn Tavares")]);
    expect(lit()).toEqual(pressed());
    await press("Show source 2");
    expect(pressed()).toEqual([]);
    expect(lit()).toEqual([]);
    expect(recorded()).toEqual(["see-source", "see-source"]);
  });

  it("keeps the lamp on that a visitor presses while it's on by itself", async () => {
    await show(<Gallery />);
    await wait(700);
    await wait(0);
    expect(lit()).toEqual(only("Show source 1"));
    await press("Show source 1");
    await wait(10_000);
    expect(pressed()).toEqual(only("Show source 1"));
    expect(lit()).toEqual(pressed());
  });

  it("goes down to the picture on a phone, every time it's pressed", async () => {
    makeNarrow(true);
    await show(<Gallery />);
    for (let presses = 1; presses <= 2; presses++) {
      await press("Show source 3");
      expect(pressed()).toEqual(only("Show source 3"));
      expect(Element.prototype.scrollIntoView).toHaveBeenCalledTimes(presses);
    }
  });
});

/** The one button that a scene is played with. */
const button = () => document.querySelector("button")!;

describe("the bonfire", () => {
  it("posts the answer by itself, in two presses", async () => {
    await show(<Bonfire />);
    await wait(2_600);
    expect(nameOf(button())).toBe("Post for everyone here");
    await wait(480);
    expect(nameOf(button())).toBe("Send");
    await wait(1_700);
    expect(nameOf(button())).toBe("Send");
    await wait(480);
    expect(nameOf(button())).toBe("Start over");
    expect(recorded()).toEqual([]);
  });

  it("waits for a visitor who scrolls on, wherever it is", async () => {
    const look = withScrolling();
    await show(<Bonfire />);
    await look(0.7);
    await wait(10_000);
    await look(0.8);
    await wait(2_700);
    await look(0.4);
    await wait(10_000);
    expect(nameOf(button())).toBe("Post for everyone here");
    await look(0.8);
    await wait(3_000);
    expect(nameOf(button())).toBe("Post for everyone here");
    await wait(80);
    expect(nameOf(button())).toBe("Send");
    await look(0.4);
    await wait(10_000);
    expect(nameOf(button())).toBe("Send");
    await look(0.8);
    await wait(2_180);
    expect(nameOf(button())).toBe("Start over");
  });

  it("waits for whoever has the button, and takes them all the way round", async () => {
    await show(<Bonfire />);
    const first = button();
    await act(async () => first.focus());
    await wait(10_000);
    const names = [];
    for (let i = 0; i < 3; i++) {
      names.push(nameOf(button()));
      await act(async () => button().click());
      expect(document.activeElement).toBe(first);
    }
    expect(names).toEqual(["Post for everyone here", "Send", "Start over"]);
    expect(nameOf(button())).toBe("Post for everyone here");
    expect(recorded()).toEqual(Array(3).fill("post-answer"));
  });
});

describe("the bowling alley", () => {
  it("creates the event by itself, or for whoever presses, and starts over", async () => {
    await show(<BowlingAlley />);
    await wait(2_200);
    expect(nameOf(button())).toBe("Create event");
    await wait(480);
    const first = button();
    expect(nameOf(first)).toBe("Start over");
    await act(async () => first.focus());
    await act(async () => first.click());
    await wait(10_000);
    expect(nameOf(button())).toBe("Create event");
    await act(async () => first.click());
    expect(said()).toBe("Event created. Bowling");
    expect(document.activeElement).toBe(first);
    expect(recorded()).toEqual(["create-event", "create-event"]);
  });
});

describe("the vault", () => {
  it("has the answer for the exec board, and not for a new member", async () => {
    await show(<Vault />);
    expect(pressed()).toEqual([expect.stringContaining("New members")]);
    await wait(1_900);
    expect(pressed()).toEqual([expect.stringContaining("Exec board")]);
    await press("New members");
    expect(said()).toContain("I couldn't find that");
    await press("Exec board");
    expect(said()).toContain("$1,460 of the $6,200");
    expect(recorded()).toEqual(["change-asker", "change-asker"]);
  });
});
