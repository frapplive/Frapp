// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bindPostHogAdapterForTests,
  createMemoryPostHogAdapter,
} from "../../lib/posthog/client";
import { LANDING_CTA_EVENT } from "../../lib/posthog/events";
import { MovieScreen } from "./movie-screen";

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
  document.body.innerHTML = "<div id='theater'></div>";
  root = createRoot(document.getElementById("theater")!);
  await act(async () => root.render(<MovieScreen />));
  await wait(0);
});
afterEach(async () => {
  await act(async () => root.unmount());
  bindPostHogAdapterForTests(null);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const wait = (ms: number) => act(async () => vi.advanceTimersByTime(ms));
const button = () => document.querySelector("button")!;
const press = () => act(async () => button().click());
/** What is on the big screen, as a screen reader hears it. */
const showing = () =>
  [...document.querySelectorAll("img")]
    .filter((picture) => !picture.closest("[aria-hidden=true]"))
    .map((picture) => picture.alt.split(":")[0]);

const MESSAGE = ["Your message"];
const EVENT = ["The event, filled in"];

describe("the message on the big screen becomes an event", () => {
  it("by itself, once there was time to read it, and nothing is recorded", async () => {
    expect(showing()).toEqual(MESSAGE);
    await wait(2_500);
    expect(showing()).toEqual(MESSAGE);
    await wait(200);
    expect(showing()).toEqual(EVENT);
    expect(recorded()).toHaveLength(0);
  });

  it("when you press, and goes back when you press again", async () => {
    expect(button().getAttribute("aria-label")).toBe("Make it an event");
    await press();
    expect(showing()).toEqual(EVENT);
    expect(button().getAttribute("aria-label")).toBe("See the message again");
    await press();
    expect(showing()).toEqual(MESSAGE);
    expect(recorded()).toHaveLength(2);
    for (const pressed of recorded())
      expect(pressed).toMatchObject({ cta: "make-event", surface: "scene" });
  });

  it("only if you haven't pressed first", async () => {
    await press();
    await press();
    await wait(10_000);
    expect(showing()).toEqual(MESSAGE);
  });

  it("and the button stays in sight as it moves, if you got to it by keyboard", async () => {
    const broughtIntoView = vi.fn();
    button().scrollIntoView = broughtIntoView;
    await press();
    expect(broughtIntoView).not.toHaveBeenCalled();
    button().focus();
    await press();
    expect(broughtIntoView).toHaveBeenCalledOnce();
  });
});
