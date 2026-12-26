// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bindPostHogAdapterForTests,
  createMemoryPostHogAdapter,
} from "../../lib/posthog/client";
import { LANDING_CTA_EVENT } from "../../lib/posthog/events";
import { Camera } from "./camera";
import { Kitchen } from "./kitchen";
import { MoreTime } from "./more-time";

let root: ReturnType<typeof createRoot>;
let recorded: () => Record<string, unknown>[];
beforeEach(() => {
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
/** Puts a scene on the page, in view. */
async function look(scene: React.ReactNode) {
  await act(async () => root.render(scene));
  await wait(0);
}
const button = (label: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
const press = (label: string) =>
  act(async () => {
    button(label)!.focus();
    button(label)!.click();
  });
const focused = () => document.activeElement?.getAttribute("aria-label");
const shown = () =>
  [...document.querySelectorAll<HTMLImageElement>("img[data-shown]")]
    .map((picture) => picture.alt)
    .join(" ");

describe("the tasks on the fridge", () => {
  const PIZZA = "Claim: Pick up the pizza";
  const FOOD_BANK = "Claim: Drive people to the food bank";
  const CHAIRS = "Claim: Stay and stack the chairs";
  const isOpen = (label: string) =>
    button(label)!.closest("[data-claimed]") === null;

  it("claims the pizza when the visitor only looks", async () => {
    await look(<Kitchen />);
    await wait(2_600);
    expect(shown()).toBe("Up for grabs, 3 unclaimed.");
    await wait(100);
    expect(shown()).toBe(
      "Up for grabs, 2 unclaimed. It's yours. Pick up the pizza.",
    );
    expect(isOpen(PIZZA)).toBe(false);
    expect(recorded()).toHaveLength(0);
  });

  it("leaves it to a visitor who presses, and starts over once all three are theirs", async () => {
    await look(<Kitchen />);
    await press(CHAIRS);
    await wait(10_000);
    expect([PIZZA, FOOD_BANK].every(isOpen)).toBe(true);
    expect(shown()).toContain("It's yours. Stay and stack the chairs.");
    expect(focused()).toBe(FOOD_BANK);
    await press(FOOD_BANK);
    expect(focused()).toBe(PIZZA);
    await press(PIZZA);
    expect(focused()).toBe("Start over");
    await act(async () => (document.activeElement as HTMLElement).click());
    expect(focused()).toBe(PIZZA);
    expect(shown()).toBe("Up for grabs, 3 unclaimed.");
    expect(recorded()).toHaveLength(4);
    expect(recorded()[0]).toMatchObject({
      cta: "claim-task",
      surface: "scene",
    });
    expect(JSON.stringify(recorded())).not.toMatch(/pizza|chairs/);
  });

  it("takes a task once, however many times it's pressed on its way off", async () => {
    await look(<Kitchen />);
    await press(PIZZA);
    await press(PIZZA);
    expect([FOOD_BANK, CHAIRS].every(isOpen)).toBe(true);
    expect(shown()).toBe(
      "Up for grabs, 2 unclaimed. It's yours. Pick up the pizza.",
    );
    await press(FOOD_BANK);
    await press(CHAIRS);
    expect(
      document.querySelectorAll('button[aria-label="Start over"]'),
    ).toHaveLength(1);
    await press(PIZZA);
    expect(shown()).toContain("It's yours. Stay and stack the chairs.");
    expect(recorded()).toHaveLength(3);
  });
});

describe("the photo of the lawn", () => {
  const SHUTTER = "Take the photo";
  const scene = <Camera view={null}>{null}</Camera>;

  it("takes itself when the visitor only looks", async () => {
    await look(scene);
    await wait(2_600);
    expect(button("Confirm it")).toBeNull();
    await wait(100);
    expect(button("Confirm it")).not.toBeNull();
    expect(recorded()).toHaveLength(0);
  });

  it("can be sent back and taken again, or confirmed", async () => {
    await look(scene);
    await press(SHUTTER);
    expect(shown()).toContain("with a photo of the raked lawn");
    await press("Send it back");
    expect(shown()).toContain("still to do");
    expect(focused()).toBe(SHUTTER);
    await wait(10_000);
    expect(button("Confirm it")).toBeNull();
    await press(SHUTTER);
    await press("Confirm it");
    expect(shown()).toContain("confirmed today");
    expect(focused()).toBe("Start over");
    await press("Start over");
    expect(focused()).toBe(SHUTTER);
    expect(recorded().map(({ cta }) => cta)).toEqual(
      Array(5).fill("take-photo"),
    );
  });

  it("can be confirmed beside Andre's name too, and the keyboard goes to Start over", async () => {
    await look(scene);
    await press(SHUTTER);
    await press("Confirm it for Andre Boateng");
    expect(shown()).toContain("confirmed today");
    expect(button("Confirm it for Andre Boateng")).toBeNull();
    expect(focused()).toBe("Start over");
    expect(recorded()).toHaveLength(2);
  });
});

describe("two more days", () => {
  const APPROVE = "Approve until Sunday";

  it("is given when the visitor only looks", async () => {
    await look(<MoreTime />);
    await wait(2_400);
    expect(shown()).toContain("due November 20");
    await wait(100);
    expect(shown()).toContain("due November 22");
    expect(recorded()).toHaveLength(0);
  });

  it("can be taken back, and stays as the visitor leaves it", async () => {
    await look(<MoreTime />);
    await press(APPROVE);
    expect(shown()).toContain("due November 22");
    expect(focused()).toBe("Start over");
    await press("Start over");
    expect(focused()).toBe(APPROVE);
    await wait(10_000);
    expect(shown()).toContain("due November 20");
    expect(recorded().map(({ cta }) => cta)).toEqual([
      "give-time",
      "give-time",
    ]);
  });
});
