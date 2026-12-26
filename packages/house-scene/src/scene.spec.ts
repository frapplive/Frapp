import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aim } from "./camera";
import { HouseScene } from "./scene";
import type { Parts } from "./scene-parts";
import { DUSK } from "./stands";
import {
  FRAPP_HOUSE,
  type HouseCommand,
  type HouseEvent,
  type HouseFrame,
  type HouseSetting,
  type HouseView,
} from "./view";

const PHONE = { top: 60, right: 0, bottom: 300, left: 0 };
const ROOM: HouseView = { ...FRAPP_HOUSE, place: "room", light: 0.25 };

let now: number;
let waiting: Map<number, (now: number) => void>;
let resized: () => void;
let heard: HouseEvent[];
let pictures: number;
let listening: Map<string, () => void>;
let canvas: {
  width: number;
  height: number;
  clientWidth: number;
  clientHeight: number;
};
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

const parts = (): Parts => (scene as unknown as { parts: Parts }).parts;

/** Where the drawing thinks the words start, in from the bottom. */
const words = (): number => parts().state.frame.bottom;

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

describe("a member on their way to the app", () => {
  it("never sees the places kept for a new chapter's name", () => {
    scene.send({ type: "frame", frame: PHONE });
    scene.send({ type: "view", view: FRAPP_HOUSE });
    run(120);
    scene.send({ type: "view", view: { ...FRAPP_HOUSE, place: "through" } });
    run(180);
    expect(parts().state.dash).toBe(1);
    expect(parts().state.blank).toBeLessThan(0.02);
    // They turned out to have no chapter: it is all kept for them.
    scene.send({ type: "view", view: ROOM });
    run(180);
    expect(parts().state.blank).toBeGreaterThan(0.98);
  });
});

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
    const porch = { ...FRAPP_HOUSE, place: "porch" as const };
    scene.send({ type: "view", view: porch });
    run(60);
    expect(heard.at(-1)).toMatchObject({ type: "settled", place: "porch" });
    // Another chapter's house is up only once Frapp's has faded from over it.
    const told = heard.length;
    scene.send({ type: "view", view: { ...porch, letters: "KTG" } });
    run(2);
    expect(heard).toHaveLength(told);
    run(60);
    expect(heard.at(-1)).toMatchObject({ type: "settled", letters: "KTG" });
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

describe("on a page that has it its own way", () => {
  const theirs: HouseView = { ...FRAPP_HOUSE, letters: "LM" };
  const LAPTOP = { top: 0, right: 0, bottom: 0, left: 0 };

  beforeEach(() => {
    [canvas.clientWidth, canvas.clientHeight] = [1037, 760];
    resized();
  });

  it.each([
    { pair: "left", x: 284 },
    { pair: "right", x: 76 },
  ] as const)(
    "says where the pole is that the $pair one of two houses shares",
    ({ pair, x }) => {
      scene.send({ type: "setting", setting: { pair } });
      scene.send({ type: "frame", frame: LAPTOP });
      scene.send({ type: "view", view: theirs });
      // There is no saying before there is a picture of it.
      expect(scene.pole()).toBeNull();
      const seen = new Set<number>();
      for (let i = 0; i < 8; i++) {
        run(30);
        const { stage } = parts();
        const [across] = stage.project([x, 147, -236]);
        expect(scene.pole()).toEqual({ x: across, unit: stage.unit });
        seen.add(across);
      }
      // It sways with you, so a page has to go on asking.
      expect(seen.size).toBeGreaterThan(1);
    },
  );

  it("has no pole to share for a house by itself", () => {
    scene.send({ type: "frame", frame: LAPTOP });
    scene.send({ type: "view", view: theirs });
    run(5);
    expect(scene.pole()).toBeNull();
  });

  it("is drawn no sharper than it is seen", () => {
    vi.stubGlobal("devicePixelRatio", 2);
    scene.send({ type: "frame", frame: LAPTOP });
    scene.send({ type: "view", view: theirs });
    run(5);
    expect(canvas.width).toBe(2074);
    scene.send({ type: "setting", setting: { shown: 0.5 } });
    run(5);
    expect(canvas.width).toBe(1037);
    scene.send({ type: "setting", setting: {} });
    run(5);
    expect(canvas.width).toBe(2074);
  });

  it("is so from its first picture when it is told that before anything else", () => {
    const setting: HouseSetting = { pair: "right", moon: null };
    scene.send({ type: "setting", setting });
    scene.send({ type: "frame", frame: LAPTOP });
    scene.send({ type: "view", view: { ...theirs, lit: false } });
    run(1);
    expect(parts().state).toMatchObject({
      setting,
      awake: 0,
      moon: { at: 0 },
    });
    expect(scene.pole()).not.toBeNull();
    expect(failures()).toEqual([]);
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
    // 390 points at 1.25 is 487.5: half a dot would be a bright line down the side.
    expect(canvas.width).toBe(487);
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

it("fades one house into the next where its words are, and lets go of the last picture", () => {
  scene.send({ type: "frame", frame: PHONE });
  scene.send({ type: "view", view: FRAPP_HOUSE });
  run(60);
  scene.send({ type: "view", view: { ...FRAPP_HOUSE, letters: "KTG" } });
  // The new screen's words are measured a moment after it.
  run(2);
  scene.send({ type: "frame", frame: { ...PHONE, bottom: 420 } });
  run(1);
  expect(words()).toBe(420);
  expect(parts().stage.before).not.toBeNull();
  run(60);
  expect(parts().state.before).toBe(0);
  expect(parts().stage.before).toBeNull();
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

it("makes room for the words in the same time on a phone that draws few pictures", () => {
  const typed = { ...PHONE, bottom: 470 };
  const after = (pictures: number, gap: number) => {
    scene.send({ type: "frame", frame: PHONE });
    scene.send({ type: "view", view: FRAPP_HOUSE });
    run(120);
    scene.send({ type: "frame", frame: typed });
    run(pictures, gap);
    return words();
  };
  const quick = after(20, 15);
  expect(quick).toBeGreaterThan(PHONE.bottom + 50);
  expect(Math.abs(after(2, 150) - quick)).toBeLessThan(4);
  // However late one is, it never goes past where it was going.
  expect(after(1, 5000)).toBeCloseTo(typed.bottom, 0);
});

it("takes a chapter's flag down as the words come up, not once they are there", () => {
  const theirs: HouseView = { ...FRAPP_HOUSE, letters: "KTG", place: "porch" };
  scene.send({ type: "frame", frame: { ...PHONE, bottom: 250 } });
  scene.send({ type: "view", view: theirs });
  run(240);
  const flies = () => parts().state.flies?.at;
  expect(flies()).toBe(1);
  scene.send({ type: "frame", frame: { ...PHONE, bottom: 520 } });
  run(3);
  expect(words()).toBeLessThan(400);
  expect(flies()).toBeLessThan(1);
  run(240);
  expect(flies()).toBeCloseTo(0);
});

/** The heights of the porch: the point of its gable, the top of the code's lights, and its step. */
const [GABLE, LIGHTS, STEP] = [54, 150, 232];

/** The screens it is drawn for, and as much of each as words with a keyboard under them leave free. */
const SCREENS = [
  [320, 568],
  [375, 667],
  [390, 844],
  [393, 852],
  [440, 956],
  [1280, 720],
].map(([width = 0, height = 0]) => ({ width, height }));

/** The free part of a screen with `bottom` of words on it, the way the apps give it. */
const free = (
  { width, height }: (typeof SCREENS)[number],
  bottom: number,
): HouseCommand & { type: "frame"; frame: HouseFrame } => ({
  type: "frame",
  frame:
    width > 900
      ? { top: 40, right: 0, bottom: 40, left: 440 }
      : {
          top: 60,
          right: 0,
          bottom: Math.min(bottom, height - (height < 600 ? 190 : 250)),
          left: 0,
        },
});

/** Where the words start, and how far over them the dark reaches at least. */
const line = ({ width, height }: (typeof SCREENS)[number]): number =>
  height - parts().state.frame.bottom - (width > 900 ? 0 : DUSK);

/** Opens it on a screen. Only the camera is asked about, so nothing is drawn. */
function onA(
  { width, height }: (typeof SCREENS)[number],
  ...commands: HouseCommand[]
) {
  canvas.clientWidth = width;
  canvas.clientHeight = height;
  (scene as unknown as { paint: () => void }).paint = () => aim(parts());
  resized();
  commands.forEach((command) => scene.send(command));
}

/** Where on the screen the middle of the room's wall is, and how big. */
const wall = () => {
  const { stage } = parts();
  const [, y, scale] = stage.project([180, 90, 300]);
  return { y, scale };
};

/** Runs on, and says how much the wall's speed changes at most from one picture to the next. */
function jolt(count: number): number {
  let [last, step, most] = [wall().y, 0, 0];
  for (let i = 0; i < count; i++) {
    run(1);
    const next = wall().y - last;
    most = Math.max(most, Math.abs(next - step));
    [last, step] = [wall().y, next];
  }
  return most;
}

describe.each(SCREENS)("on a screen of $width by $height", (screen) => {
  const porch: HouseView = { ...FRAPP_HOUSE, place: "porch" };

  it("only comes closer on the way up to the porch, and stops with the door and its lights in the clear", () => {
    onA(screen, free(screen, 300), { type: "view", view: FRAPP_HOUSE });
    run(60);
    const { stage, state } = parts();
    let last = stage.scaleAt(0);
    scene.send(free(screen, 470));
    scene.send({ type: "view", view: porch });
    const start = last;
    for (let i = 0; i < 60; i++) {
      run(1);
      expect(stage.scaleAt(0)).toBeGreaterThanOrEqual(last - 1e-4);
      last = stage.scaleAt(0);
    }
    expect(last).toBeGreaterThan(start);
    const { top } = state.frame;
    const down = (y: number) => stage.project([180, y, -18])[1];
    expect(down(LIGHTS)).toBeGreaterThanOrEqual(top);
    expect(down(STEP)).toBeLessThanOrEqual(line(screen) + 0.5);
    // On a screen too short for all of it, it is the gable that has to go.
    if (line(screen) - top > 240 * stage.unit)
      expect(down(GABLE)).toBeGreaterThanOrEqual(top + 11.9);
  });

  it("turns back on the way up without a jump", () => {
    onA(screen, free(screen, 300), { type: "view", view: FRAPP_HOUSE });
    run(60);
    const { stage } = parts();
    const start = stage.scaleAt(0);
    scene.send(free(screen, 470));
    scene.send({ type: "view", view: porch });
    run(20);
    scene.send(free(screen, 300));
    scene.send({ type: "view", view: FRAPP_HOUSE });
    for (let i = 0; i < 60; i++) {
      const last = stage.scaleAt(0);
      run(1);
      expect(Math.abs(stage.scaleAt(0) - last)).toBeLessThan(0.08);
    }
    expect(stage.scaleAt(0)).toBeCloseTo(start);
  });

  it.each([true, false])(
    "fades into the next house where it will stay (motion reduced: %s)",
    (reduced) => {
      const { stage } = parts();
      onA(screen, { type: "motion", reduced }, free(screen, 300), {
        type: "view",
        view: FRAPP_HOUSE,
      });
      run(60);
      const now = () => [stage.scaleAt(0), stage.project([180, 54, 0])[1]];
      scene.send(free(screen, 470));
      scene.send({ type: "view", view: { ...porch, letters: "KTG" } });
      run(1);
      const opened = now();
      run(60);
      now().forEach((at, i) => expect(at).toBeCloseTo(opened[i] ?? 0));
    },
  );

  it.each(["chapter", "council"] as const)(
    "walks into the %s's room in one move",
    (room) => {
      onA(screen, free(screen, 300), { type: "view", view: FRAPP_HOUSE });
      run(60);
      scene.send(free(screen, 470));
      scene.send({ type: "view", view: { ...ROOM, room, look: "name" } });
      const { state } = parts();
      let last = 0;
      while (state.walk < 1) {
        run(1);
        // Once you are in, the room never backs away again.
        if (state.walk > 0.64)
          expect(wall().scale).toBeGreaterThanOrEqual(last - 1e-4);
        last = wall().scale;
      }
      const { y, scale } = wall();
      run(90);
      expect(Math.abs(wall().y - y)).toBeLessThan(1);
      expect(wall().scale).toBeCloseTo(scale);
    },
  );

  it.each([0.3, 0.6, 0.8, 0.95])(
    "bends toward where the words have moved when it is %f of the way in",
    (when) => {
      onA(screen, free(screen, 300), { type: "view", view: FRAPP_HOUSE });
      scene.send({ type: "view", view: { ...ROOM, look: "name" } });
      const { state } = parts();
      while (state.walk < when) run(1);
      scene.send(free(screen, 470));
      expect(jolt(200)).toBeLessThan(5);
      const { y } = wall();
      scene.send({ type: "finish" });
      run(30);
      expect(Math.abs(wall().y - y)).toBeLessThan(1);
    },
  );

  it("turns to your seat, and back from it, without a jump", () => {
    const council: HouseView = { ...ROOM, room: "council", name: "IFC" };
    onA(screen, free(screen, 470), {
      type: "view",
      view: { ...council, look: "name" },
    });
    run(60);
    const seat = { title: "President", name: "" };
    scene.send({ type: "view", view: { ...council, look: "seat", seat } });
    expect(jolt(60)).toBeLessThan(4);
    scene.send({ type: "view", view: { ...council, look: "name" } });
    expect(jolt(60)).toBeLessThan(4);
  });
});

it("puts your seat up on a phone's whole wall without a jump, whatever the eye is on", () => {
  const council: HouseView = { ...ROOM, room: "council", name: "IFC" };
  const [phone] = SCREENS.slice(2);
  onA(phone!, free(phone!, 470), { type: "view", view: council });
  run(60);
  const { y } = wall();
  const seat = { title: "President", name: "" };
  scene.send({ type: "view", view: { ...council, seat } });
  expect(jolt(60)).toBeLessThan(4);
  expect(wall().y).not.toBeCloseTo(y);
});
