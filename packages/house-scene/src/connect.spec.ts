import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { connect } from "./connect";
import { HouseLink } from "./link";
import type { HouseScene } from "./scene";
import { FRAPP_HOUSE } from "./view";

const scene = { send: vi.fn(), glance: vi.fn(), stop: vi.fn() };
const FRAME = { top: 0, right: 0, bottom: 0, left: 440 };

let link: HouseLink;
let page: EventTarget;
let run: AbortController;
const told = () => scene.send.mock.calls.map(([{ type }]) => type);
const move = (pointerType: string, clientX: number) =>
  page.dispatchEvent(
    Object.assign(new Event("pointermove"), { pointerType, clientX }),
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("window", { innerWidth: 1000 });
  [link, page, run] = [
    new HouseLink(),
    new EventTarget(),
    new AbortController(),
  ];
  link.show(FRAPP_HOUSE);
  connect(scene as unknown as HouseScene, link, {
    over: run.signal,
    turnsOver: page,
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("a drawing on a website", () => {
  it("shows what the page had said before it was there, and what it says from then on", () => {
    expect(told()).toEqual(["motion", "pause", "view"]);
    link.leaveFree(FRAME);
    expect(scene.send).toHaveBeenLastCalledWith({
      type: "frame",
      frame: FRAME,
    });
  });

  it("turns after a mouse, from one side of the window to the other, and not after a finger", () => {
    move("touch", 900);
    [0, 500, 1000].forEach((x) => move("mouse", x));
    expect(scene.glance.mock.calls).toEqual([[-1], [0], [1]]);
  });

  it("stops when it is over, and hears nothing more", () => {
    run.abort();
    expect(scene.stop).toHaveBeenCalledOnce();
    scene.send.mockClear();
    link.leaveFree(FRAME);
    move("mouse", 500);
    expect(scene.send).not.toHaveBeenCalled();
    expect(scene.glance).not.toHaveBeenCalled();
  });
});
