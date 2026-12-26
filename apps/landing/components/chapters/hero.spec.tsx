// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Hero } from "./hero";
import { scrollTo, stubBrowser, StubbedHouse } from "./__mocks__/house";

vi.mock("@repo/house-scene", () => ({ HouseScene: StubbedHouse }));

let root: Root;

/** The house Frapp started in, on a page `width` wide. */
async function open(width: number, phone = false) {
  stubBrowser({ phone });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(260);
  document.body.innerHTML = "<div id='page'></div>";
  const page = document.getElementById("page")!;
  root = createRoot(page);
  await act(async () => root.render(<Hero startUrl="/start" />));
  await scrollTo(page.querySelector("canvas")!, "on screen");
  return StubbedHouse.all[0]!;
}

afterEach(async () => {
  await act(async () => root.unmount());
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the house Frapp started in", () => {
  it.each([
    { where: "beside them on a laptop", width: 1440, left: 1440 * 0.44 },
    { where: "no further over on a wide screen", width: 2560, left: 760 },
  ])("leaves the words their room: $where", async ({ width, left }) => {
    const house = await open(width);
    expect(house.last("frame")!.frame).toMatchObject({ left, top: 0 });
  });

  it("leaves the words their room: under them on a phone", async () => {
    const house = await open(390, true);
    expect(house.last("frame")!.frame).toMatchObject({ left: 0, top: 270 });
  });

  it("has a moon only where there is sky for it beside the roof", async () => {
    const narrow = await open(1440);
    expect(narrow.last("setting")!.setting.moon).toBeNull();
    await act(async () => root.unmount());
    const wide = await open(2560);
    expect(wide.last("setting")!.setting.moon).toBeGreaterThan(0);
  });
});
