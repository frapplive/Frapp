import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HouseScene } from "./scene";
import { FRAPP_HOUSE, type HouseEvent, type HouseView } from "./view";

const PHONE = { top: 60, right: 0, bottom: 300, left: 0 };
const ROOM: HouseView = { ...FRAPP_HOUSE, place: "room", light: 0.25 };

let now: number;
let waiting: Map<number, (now: number) => void>;
let resized: () => void;
let heard: HouseEvent[];
let pictures: number;
let listening: Map<string, () => void>;
let canvas: { width: number; height: number; clientWidth: number };
let scene: HouseScene;

/** A canvas that draws nothing, but minds what a real one minds. */
function context(): unknown {
  const gradient = { addColorStop: () => {} };
  const known: Record<string, unknown> = {
    globalAlpha: 1,
    measureText: (text: string) => ({ width: text.length * 6 }),
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    createPattern: () => null,
    createImageData: () => ({ data: [] }),
    arc: (_x: number, _y: number, radius: number) => {
      if (radius < 0) throw new Error(`The radius provided (${radius})`);
    },
    // Set once at the start of every picture.
    setTransform: () => {},
  };
  return new Proxy(known, {
    get: (target, key: string) => (key in target ? target[key] : () => {}),
  });
}

/** Runs the screen on for so many of its pictures, `gap` milliseconds apart. */
function run(count: number, gap = 1000 / 60): void {
  for (let i = 0; i < count; i++) {
    now += gap;
    const due = [...waiting.values()];
    waiting.clear();
    due.forEach((callback) => callback(now));
  }
}

/** Where the drawing thinks the words start, in from the bottom. */
const words = (): number =>
  (scene as unknown as { parts: { state: { frame: { bottom: number } } } })
    .parts.state.frame.bottom;

beforeEach(async () => {
  now = 1000;
  waiting = new Map();
  listening = new Map();
  heard = [];
  pictures = 0;
  let requests = 0;
  const listen = {
    addEventListener: (type: string, listener: () => void) =>
      listening.set(type, listener),
    removeEventListener: (type: string) => listening.delete(type),
  };
  vi.stubGlobal("performance", { now: () => now });
  vi.stubGlobal(
    "requestAnimationFrame",
    (callback: (now: number) => void): number => {
      waiting.set(++requests, callback);
      return requests;
    },
  );
  vi.stubGlobal("cancelAnimationFrame", (id: number) => waiting.delete(id));
  vi.stubGlobal("devicePixelRatio", 3);
  vi.stubGlobal(
    "Path2D",
    class {
      constructor() {
        return context() as object;
      }
    },
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        resized = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("document", {
    ...listen,
    hidden: false,
    fonts: { load: () => Promise.resolve() },
    createElement: () => ({ getContext: context }),
  });
  const ctx = context() as Record<string, unknown>;
  ctx.setTransform = () => {};
  canvas = {
    width: 0,
    height: 0,
    clientWidth: 390,
    clientHeight: 844,
    getContext: () => ctx,
    ...listen,
  } as never;
  scene = new HouseScene(canvas as never, (event) => heard.push(event), {
    family: "Figtree",
  });
  const drawing = scene as unknown as { paint: () => void };
  const paint = drawing.paint.bind(scene);
  drawing.paint = () => {
    pictures++;
    paint();
  };
  resized();
  await new Promise((resolve) => setTimeout(resolve));
});
afterEach(() => vi.unstubAllGlobals());

const failures = () => heard.filter(({ type }) => type === "failed");

describe("the screen changing under it", () => {
  it("lives through a window that is narrower than the words last left free", () => {
    canvas.clientWidth = 1100;
    resized();
    scene.send({ type: "frame", frame: { ...PHONE, left: 480, bottom: 40 } });
    scene.send({ type: "view", view: FRAPP_HOUSE });
    run(5);
    canvas.clientWidth = 320;
    resized();
    run(5);
    expect(failures()).toEqual([]);
    scene.send({ type: "frame", frame: PHONE });
    scene.send({ type: "view", view: { ...FRAPP_HOUSE, place: "porch" } });
    run(60);
    expect(heard.at(-1)).toMatchObject({ type: "settled", place: "porch" });
  });

  it("says so when it can't be drawn at its new size", () => {
    scene.send({ type: "frame", frame: PHONE });
    scene.send({ type: "view", view: FRAPP_HOUSE });
    run(5);
    vi.stubGlobal("devicePixelRatio", 2);
    (scene as unknown as { paint: () => void }).paint = () => {
      throw new Error("no canvas");
    };
    resized();
    expect(failures()).toHaveLength(1);
  });

  it("is as sharp as the screen it was moved to", () => {
    scene.send({ type: "frame", frame: PHONE });
    scene.send({ type: "view", view: FRAPP_HOUSE });
    run(5);
    expect(canvas.width).toBe(390 * 2.5);
    vi.stubGlobal("devicePixelRatio", 1);
    run(5);
    expect(canvas.width).toBe(390);
  });

  it("draws again when it comes back, though nothing moves", () => {
    scene.send({ type: "motion", reduced: true });
    scene.send({ type: "frame", frame: PHONE });
    scene.send({ type: "view", view: FRAPP_HOUSE });
    run(200);
    pictures = 0;
    run(60);
    expect(pictures).toBe(0);
    listening.get("contextrestored")?.();
    run(2);
    expect(pictures).toBeGreaterThan(0);
  });
});

describe("how often it draws", () => {
  beforeEach(() => {
    scene.send({ type: "frame", frame: PHONE });
    scene.send({ type: "view", view: FRAPP_HOUSE });
  });

  it("stays at 30 a second at rest, also once it draws less sharply", () => {
    run(140);
    const sharp = canvas.width;
    // A phone that can't keep up.
    run(200, 60);
    expect(canvas.width).toBeLessThan(sharp);
    run(120);
    pictures = 0;
    run(60);
    expect(pictures).toBeLessThanOrEqual(31);
    expect(waiting.size).toBe(1);
  });

  it("has one picture on its way when something is asked for in the middle of one", () => {
    const told = scene as unknown as { tell: (event: HouseEvent) => void };
    told.tell = (event) => {
      if (event.type === "settled")
        scene.send({ type: "frame", frame: { ...PHONE, bottom: 320 } });
    };
    scene.send({ type: "view", view: ROOM });
    run(200);
    expect(waiting.size).toBe(1);
  });

  it("doesn't count the time away as a picture that came late", () => {
    run(30);
    now += 60_000;
    listening.get("visibilitychange")?.();
    run(30);
    scene.send({ type: "view", view: { ...FRAPP_HOUSE, place: "porch" } });
    run(60);
    const pace = heard.find(({ type }) => type === "pace");
    expect(pace).toMatchObject({ slow: 0 });
  });
});

it("comes to rest over the words after the walk without a lurch", () => {
  scene.send({ type: "frame", frame: PHONE });
  scene.send({ type: "view", view: FRAPP_HOUSE });
  run(60);
  scene.send({ type: "frame", frame: { ...PHONE, bottom: 470 } });
  scene.send({ type: "view", view: { ...ROOM, look: "name" } });
  let [at, step] = [words(), 0];
  for (let i = 0; i < 260; i++) {
    run(1);
    const next = words() - at;
    // Neither the place nor the speed may jump from one picture to the next.
    expect(Math.abs(next - step)).toBeLessThan(8);
    [at, step] = [words(), next];
  }
  expect(words()).toBeCloseTo(470, 0);
});
