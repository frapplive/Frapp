// @vitest-environment jsdom
import { act } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bindPostHogAdapterForTests,
  createMemoryPostHogAdapter,
} from "../../lib/posthog/client";
import { LANDING_CTA_EVENT } from "../../lib/posthog/events";
import { MOST_PEOPLE } from "./bleachers";
import { Gym } from "./gym";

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
  document.body.innerHTML = "<div id='gym'></div>";
  root = createRoot(document.getElementById("gym")!);
  await act(async () => root.render(<Gym />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  bindPostHogAdapterForTests(null);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const slider = () => document.querySelector("input")!;
const score = () =>
  [...document.querySelectorAll("p b")].map((b) => b.textContent);

async function moveTo(people: number) {
  await act(async () => {
    // React listens for the browser's own change, not for a value set on the element.
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(slider(), String(people));
    slider().dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const wait = (ms: number) => act(async () => vi.advanceTimersByTime(ms));

describe("how many people are in your chapter (#8871)", () => {
  it("splits the same $39 among however many there are", async () => {
    expect(score()).toEqual(["48", "$39", "81¢"]);
    await moveTo(30);
    expect(score()).toEqual(["30", "$39", "$1.30"]);
    expect(slider().getAttribute("aria-valuetext")).toBe(
      "30 people, $1.30 a person a month",
    );
  });

  it("has a seat for everybody on every size of screen", async () => {
    const seated = () =>
      [...document.querySelectorAll("svg")].map(
        (stands) => stands.querySelectorAll("circle").length,
      );
    expect(seated()).toEqual([48, 48, 48]);
    await moveTo(MOST_PEOPLE);
    expect(seated()).toEqual([MOST_PEOPLE, MOST_PEOPLE, MOST_PEOPLE]);
  });

  it("records one change once the number settles, and never the number", async () => {
    for (const people of [60, 75, 90]) {
      await moveTo(people);
      await wait(300);
    }
    expect(recorded()).toHaveLength(0);
    await wait(1_000);
    expect(recorded()).toHaveLength(1);
    expect(recorded()[0]).toMatchObject({ cta: "set-people", surface: "page" });
    expect(JSON.stringify(recorded())).not.toContain("90");
  });

  it("records a number picked just before the visitor leaves", async () => {
    await moveTo(90);
    await act(async () => window.dispatchEvent(new Event("pagehide")));
    expect(recorded()).toHaveLength(1);
    await moveTo(70);
    await act(async () => root.render(null));
    expect(recorded()).toHaveLength(2);
    await wait(2_000);
    expect(recorded()).toHaveLength(2);
  });

  it("counts everybody when the slider moved before the script was ready", async () => {
    await act(async () => root.unmount());
    const page = document.getElementById("gym")!;
    page.innerHTML = renderToString(<Gym />);
    slider().value = "60";
    await act(async () => {
      root = hydrateRoot(page, <Gym />);
    });
    expect(slider().value).toBe("60");
    expect(score()).toEqual(["60", "$39", "65¢"]);
  });

  it("puts the number back when a touch on it turns out to be a scroll", async () => {
    await moveTo(90);
    await wait(2_000);
    await act(async () => {
      slider().dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });
    await moveTo(160);
    await act(async () => {
      slider().dispatchEvent(new Event("pointercancel", { bubbles: true }));
    });
    expect(score()[0]).toBe("90");
    await wait(2_000);
    expect(recorded()).toHaveLength(1);
  });
});
