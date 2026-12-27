// @vitest-environment jsdom
import { FRAPP_HOUSE } from "@repo/house-scene/view";
import * as Sentry from "@sentry/nextjs";
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  reduceMotion,
  resize,
  scrollTo,
  stubBrowser,
  StubbedHouse,
  watched,
} from "./__mocks__/house";
import type { Placing } from "./run-house";

vi.mock("@repo/house-scene", () => ({ HouseScene: StubbedHouse }));
vi.mock("@sentry/nextjs", () => ({ captureMessage: vi.fn() }));

const DRAWN = { type: "drawn" } as const;
let shown = 0.5;
const placed = vi.fn<Placing>(() => ({
  frame: { left: 440 },
  setting: { pair: "left", shown },
}));

let root: ReturnType<typeof createRoot>;
let onUp: ReturnType<typeof vi.fn<(up: boolean) => void>>;
const canvases = () => [...document.querySelectorAll("canvas")];
const house = () => StubbedHouse.all.at(-1)!;
const paused = () => house().last("pause")?.paused;
const pole = () => canvases()[0]!.style.getPropertyValue("--pole");
/** The next picture on the screen. */
const frame = () => act(() => new Promise(requestAnimationFrame));
/** The page goes this far in 60 ms. */
const scrollBy = (far: number) =>
  act(async () => {
    await new Promise((go) => setTimeout(go, 60));
    vi.stubGlobal("scrollY", window.scrollY + far);
    window.dispatchEvent(new Event("scroll"));
  });

/** A page with this many houses on it, which says once a visit when one can't be drawn. */
async function open(houses = 1, options?: Parameters<typeof stubBrowser>[0]) {
  stubBrowser(options);
  vi.resetModules();
  const { LiveHouse } = await import("./live-house");
  onUp = vi.fn();
  document.body.innerHTML = "<div id='page'></div>";
  root = createRoot(document.getElementById("page")!);
  await act(async () =>
    root.render(
      <StrictMode>
        {Array.from({ length: houses }, (_, i) => (
          <section key={i}>
            <LiveHouse view={FRAPP_HOUSE} {...{ placed, onUp }} glances />
            <p>Words</p>
          </section>
        ))}
      </StrictMode>,
    ),
  );
}

beforeEach(() => vi.clearAllMocks());
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

describe("a house on the page", () => {
  it("is fetched a screen before anybody gets to it, once", async () => {
    await open();
    await scrollTo(canvases()[0]!, "far");
    expect(StubbedHouse.all).toHaveLength(0);
    await scrollTo(canvases()[0]!, "near");
    await scrollTo(canvases()[0]!, "on screen");
    expect(StubbedHouse.all).toHaveLength(1);
  });

  it("draws nothing for as long as the page flies past, and goes on when it lands", async () => {
    await open();
    await scrollBy(3000);
    await scrollTo(canvases()[0]!, "near");
    for (let flicks = 0; flicks < 4; flicks++) await scrollBy(3000);
    const pauses = house().told.filter(({ type }) => type === "pause");
    expect(pauses).not.toContainEqual({ type: "pause", paused: false });
    expect(paused()).toBe(true);
    await vi.waitFor(() => expect(paused()).toBe(false));
    await house().says(DRAWN);
    await scrollTo(canvases()[0]!, "on screen");
    await scrollBy(-3000);
    expect(paused()).toBe(true);
    await vi.waitFor(() => expect(paused()).toBe(false));
  });

  it("is there for somebody who reads their way down without stopping", async () => {
    await open();
    await scrollTo(canvases()[0]!, "near");
    for (let lines = 0; lines < 4; lines++) {
      await scrollBy(10);
      expect(paused()).toBe(false);
    }
  });

  it("isn't drawn after the page flew right past it, until it is near again", async () => {
    await open();
    await scrollBy(3000);
    await scrollTo(canvases()[0]!, "near");
    await scrollTo(canvases()[0]!, "far");
    await scrollBy(0);
    await scrollBy(0);
    await scrollBy(0);
    expect(paused()).toBe(true);
    await scrollTo(canvases()[0]!, "near");
    expect(paused()).toBe(false);
  });

  it("hears where it stands before what it shows, and comes up with its first picture", async () => {
    await open();
    await scrollTo(canvases()[0]!, "near");
    const heard = house().told.map(({ type }) => type);
    expect(heard.slice(0, 5)).toEqual([
      "motion",
      "pause",
      "setting",
      "frame",
      "view",
    ]);
    expect(house().last("frame")!.frame).toEqual({
      top: 0,
      right: 0,
      bottom: 0,
      left: 440,
    });
    expect(canvases()[0]!.dataset.up).toBeUndefined();
    await house().says(DRAWN);
    expect(canvases()[0]!.dataset.up).toBe("true");
    expect(onUp.mock.calls).toEqual([[true]]);
  });

  it("only draws while it can be seen, after its first picture", async () => {
    await open();
    await scrollTo(canvases()[0]!, "near");
    expect(paused()).toBe(false);
    await house().says(DRAWN);
    expect(paused()).toBe(true);
    await scrollTo(canvases()[0]!, "on screen");
    expect(paused()).toBe(false);

    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(paused()).toBe(true);
    hidden.mockRestore();
    document.dispatchEvent(new Event("visibilitychange"));
    expect(paused()).toBe(false);

    await scrollTo(canvases()[0]!, "far");
    expect(paused()).toBe(true);
  });

  it("stands still for somebody who asked for less motion, also from now on", async () => {
    await open(1, { reduced: true });
    await scrollTo(canvases()[0]!, "on screen");
    expect(house().options.reduced).toBe(true);
    expect(house().last("motion")!.reduced).toBe(true);
    // It draws what has changed before anybody is back to see it.
    await house().says(DRAWN);
    await scrollTo(canvases()[0]!, "far");
    expect(paused()).toBe(false);
    await reduceMotion(false);
    expect(paused()).toBe(true);
    expect(house().last("motion")!.reduced).toBe(false);
    await reduceMotion(true);
    expect(house().last("motion")!.reduced).toBe(true);
  });

  it("tells its stylesheet how big it is shown and where the shared pole is", async () => {
    await open();
    await scrollTo(canvases()[0]!, "on screen");
    const { style } = canvases()[0]!;
    expect(style.getPropertyValue("--shown")).toBe("0.5");
    expect(style.getPropertyValue("--pole")).toBe("300px");
    expect(style.getPropertyValue("--unit")).toBe("2px");
  });

  it("follows the pole from one picture to the next while it can be seen, and after a change of size", async () => {
    await open();
    await scrollTo(canvases()[0]!, "on screen");
    await house().says(DRAWN);
    for (const x of [310, 320]) {
      house().poleAt = { x, unit: 2 };
      await frame();
      expect(pole()).toBe(`${x}px`);
    }
    await scrollTo(canvases()[0]!, "far");
    const { asked } = house();
    house().poleAt = { x: 330, unit: 2 };
    await frame();
    await frame();
    expect(house().asked).toBe(asked);
    expect(pole()).toBe("320px");
    await resize(canvases()[0]!);
    expect(pole()).toBe("330px");
  });

  it("is measured again when the page changes size, but not on its way out", async () => {
    await open();
    await scrollTo(canvases()[0]!, "on screen");
    const { style } = canvases()[0]!;
    // What is beside it says how much of it is free.
    for (const part of [
      canvases()[0]!,
      document.querySelector("section")!,
      document.querySelector("section p")!,
    ]) {
      shown = shown / 2;
      await resize(part);
      expect(house().last("setting")!.setting.shown).toBe(shown);
      expect(style.getPropertyValue("--shown")).toBe(String(shown));
    }
    shown = 0.5;

    const measured = placed.mock.calls.length;
    const canvas = canvases()[0]!;
    document.getElementById("page")!.remove();
    await resize(canvas);
    expect(placed).toHaveBeenCalledTimes(measured);
  });

  it("turns after a mouse and not after a finger", async () => {
    await open();
    await scrollTo(canvases()[0]!, "on screen");
    const move = (pointerType: string, clientX: number) =>
      canvases()[0]!.parentElement!.dispatchEvent(
        Object.assign(new Event("pointermove"), { pointerType, clientX }),
      );
    move("touch", 0);
    move("mouse", window.innerWidth);
    expect(house().looks).toEqual([1]);
  });

  it("stops with the page, also when that goes before the drawing has come", async () => {
    await open();
    await scrollTo(canvases()[0]!, "on screen");
    await house().says(DRAWN);
    expect(watched()).toBeGreaterThan(0);
    await act(async () => root.unmount());
    expect(StubbedHouse.all.map(({ over }) => over)).toEqual([true]);
    expect(watched()).toBe(0);
    const { asked, told } = house();
    const heard = told.length;
    document.dispatchEvent(new Event("visibilitychange"));
    await frame();
    await frame();
    // A picture drawn just before is only told of a frame later.
    await house().says(DRAWN);
    await house().says({ type: "failed", message: "Too late" });
    expect(house().asked).toBe(asked);
    expect(told).toHaveLength(heard);
    expect(onUp.mock.calls).toEqual([[true]]);

    await open();
    const canvas = canvases()[0]!;
    const coming = scrollTo(canvas, "near");
    root.unmount();
    await coming;
    expect(StubbedHouse.all).toHaveLength(0);
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it("leaves the page without it when it can't be drawn, and reports that once", async () => {
    await open(2);
    StubbedHouse.broken = true;
    await scrollTo(canvases()[0]!, "on screen");
    StubbedHouse.broken = false;
    await scrollTo(canvases()[1]!, "on screen");
    await house().says(DRAWN);
    expect(canvases().map(({ dataset }) => dataset.up)).toEqual([
      undefined,
      "true",
    ]);

    await house().says({ type: "failed", message: "It broke" });
    expect(canvases()[1]!.dataset.up).toBeUndefined();
    expect(onUp).toHaveBeenLastCalledWith(false);
    expect(house().over).toBe(true);
    expect(vi.mocked(Sentry.captureMessage).mock.calls).toEqual([
      [
        "House stopped drawing",
        { level: "warning", extra: { reason: "Error: No canvas" } },
      ],
    ]);
  });
});
