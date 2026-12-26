// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scrollTo, stubBrowser, StubbedHouse } from "./__mocks__/house";
import { NextDoor } from "./next-door";

vi.mock("@repo/house-scene", () => ({ HouseScene: StubbedHouse }));

const DRAWN = { type: "drawn" } as const;

let root: Root;
const page = () => document.getElementById("page")!;
const canvases = () => [...page().querySelectorAll("canvas")];
/** The drawings of the two houses, from the left. */
const houses = () =>
  canvases().map((canvas) =>
    StubbedHouse.all.find((house) => house.canvas === canvas)!,
  );
const up = () => canvases()[0]!.parentElement!.dataset.up !== undefined;
/** Which of the two have their lights on. */
const lit = () => houses().map((house) => house.last("view")!.view.lit);
/** What has to be on screen for their lights to come on. */
const enough = () => page().querySelector("i")!;
const wait = (ms: number) => act(async () => vi.advanceTimersByTime(ms));

async function open(options?: Parameters<typeof stubBrowser>[0]) {
  vi.useFakeTimers();
  stubBrowser(options);
  document.body.innerHTML = "<div id='page'></div>";
  root = createRoot(page());
  await act(async () => root.render(<NextDoor planUrl="/plan" />));
  vi.spyOn(canvases()[0]!.parentElement!, "clientWidth", "get").mockReturnValue(
    410,
  );
  for (const canvas of canvases()) await scrollTo(canvas, "on screen");
}

beforeEach(() => open());
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("two chapters next door to each other", () => {
  it.each([
    { on: "a laptop", phone: false, shown: 1 },
    { on: "a phone", phone: true, shown: 0.5 },
  ])(
    "are the two sides of one pair, as big as there is room for on $on",
    async ({ phone, shown }) => {
      await act(async () => root.unmount());
      await open({ phone });
      const [yours, theirs] = houses().map(
        (house) => house.last("setting")!.setting,
      );
      expect(yours).toMatchObject({ pair: "left", shown });
      expect(theirs).toMatchObject({ pair: "right", shown });
    },
  );

  it("come up together, whichever is drawn first", async () => {
    const [yours, theirs] = houses();
    expect(up()).toBe(false);
    await theirs!.says(DRAWN);
    expect(up()).toBe(false);
    await yours!.says(DRAWN);
    expect(up()).toBe(true);
  });

  it("have the second one's lights come on once enough of the night has been seen", async () => {
    for (const house of houses()) await house.says(DRAWN);
    await wait(5000);
    expect(lit()).toEqual([true, false]);

    await scrollTo(enough(), "on screen");
    await wait(599);
    expect(lit()).toEqual([true, false]);
    await wait(1);
    expect(lit()).toEqual([true, true]);
  });

  it("leave them off when the visitor scrolls on, until they are back", async () => {
    for (const house of houses()) await house.says(DRAWN);
    await scrollTo(enough(), "on screen");
    await wait(400);
    await scrollTo(enough(), "far");
    await wait(5000);
    expect(lit()).toEqual([true, false]);
    await scrollTo(enough(), "on screen");
    await wait(600);
    expect(lit()).toEqual([true, true]);
  });

  it("don't put them on before there is a house to see", async () => {
    await scrollTo(enough(), "on screen");
    await wait(5000);
    expect(lit()).toEqual([true, false]);
    for (const house of houses()) await house.says(DRAWN);
    expect(lit()).toEqual([true, true]);
  });
});
