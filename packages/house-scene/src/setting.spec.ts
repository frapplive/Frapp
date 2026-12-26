import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { aim } from "./camera";
import { Director } from "./director";
import { PAPER } from "./draw/colours";
import { Stage } from "./draw/stage";
import { picture } from "./picture";
import { Photos } from "./room/photos";
import { MIDDLE } from "./room/place";
import { SceneState } from "./state";
import { FRAPP_HOUSE, type HouseSetting, type HouseView } from "./view";

/** One thing done on the canvas: what, with which paint, and where on it. */
type Stroke = { what: string; paint: string; x: number; y: number };

/** A string keeps its last place from one picture to the next, so the last of its digits are its own. */
const plain = <T>(value: T): T =>
  (typeof value === "number" ? Number(value.toFixed(6)) : value) as T;

/** A canvas that draws nothing, and says everything that was done on it. */
function recorder() {
  const strokes: Stroke[] = [];
  let at = { x: 0, y: 0, wide: 1, tall: 1 };
  let own: Record<string, unknown> = { globalAlpha: 1 };
  const kept: { at: typeof at; own: typeof own }[] = [];
  /** A gradient is known by where it goes and its colours. */
  const gradient = (...where: number[]) => {
    const stops: unknown[] = [];
    return {
      addColorStop: (...stop: unknown[]) => stops.push(stop.map(plain)),
      toString: () => JSON.stringify([where.map(plain), stops]),
    };
  };
  const say = (key: string, given: unknown[]) => {
    const along = (one: unknown, by: number) =>
      typeof one === "number" ? one * by : 0;
    strokes.push({
      what: [key, ...given.filter((one) => typeof one !== "object").map(plain)]
        .concat("at", plain(own.globalAlpha))
        .join(" "),
      paint: String(
        own[key.startsWith("stroke") ? "strokeStyle" : "fillStyle"],
      ),
      x: plain(at.x + along(given[0], at.wide)),
      y: plain(at.y + along(given[1], at.tall)),
    });
  };
  const does: Record<string, (...given: never[]) => unknown> = {
    save: () => kept.push({ at, own: { ...own } }),
    restore: () => {
      const last = kept.pop();
      if (last) ({ at, own } = last);
    },
    translate: (x: number, y: number) => {
      say("translate", [x, y]);
      at = { ...at, x: at.x + x * at.wide, y: at.y + y * at.tall };
    },
    scale: (x: number, y: number) => {
      say("scale", [x, y]);
      at = { ...at, wide: at.wide * x, tall: at.tall * y };
    },
    setTransform: (by: number) => (at = { x: 0, y: 0, wide: by, tall: by }),
    measureText: (text: string) => ({ width: text.length * 6 }),
    createLinearGradient: gradient,
    createRadialGradient: gradient,
    createPattern: () => null,
    createImageData: () => ({ data: [] }),
  };
  const ctx = new Proxy(own, {
    get: (_, key: string) =>
      does[key] ?? own[key] ?? ((...given: unknown[]) => say(key, given)),
    set: (_, key: string, value) => {
      own[key] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, strokes };
}

beforeAll(() => {
  // A path that is only moved about and filled.
  vi.stubGlobal(
    "Path2D",
    class {
      constructor() {
        return new Proxy({}, { get: () => () => undefined });
      }
    },
  );
  vi.stubGlobal("document", {
    createElement: () => ({ getContext: () => recorder().ctx }),
  });
});
afterAll(() => vi.unstubAllGlobals());

const COMPUTER = { width: 1280, height: 720, unit: 1.5, left: 0 };
const BESIDE_WORDS = { ...COMPUTER, left: 480 };

/** What some of the picture is painted with: the moon, a tree's trunk, the leaves close to the eye, the dark at the edges, and the pool of it on a floor. */
const [MOON, TRUNK, NEAR_LEAVES, EDGES, POOL] = [
  "#f6e3b4",
  "#2a1c33",
  "#10272e",
  "rgba(8,4,16,0)",
  "rgba(11,10,13,0.94)",
];

let stage: Stage;
let state: SceneState;
let director: Director;
let strokes: Stroke[];
let now: number;

/** Opens a house on a page that has it as `setting` says. */
function open(
  setting: HouseSetting = {},
  view: Partial<HouseView> = {},
  { width, height, unit, left }: typeof COMPUTER = COMPUTER,
): void {
  const { ctx, strokes: made } = recorder();
  strokes = made;
  stage = new Stage(ctx, "Figtree");
  Object.assign(stage, { width, height, unit, elapsed: 1, time: 3 });
  stage.half = (width - left) / 2;
  stage.centre = left + stage.half;
  state = new SceneState();
  state.setting = setting;
  state.frame = { top: 40, right: 0, bottom: left ? 40 : 120, left };
  director = new Director(
    stage,
    state,
    () => undefined,
    () => false,
  );
  director.show({ ...FRAPP_HOUSE, ...view });
}

/** Everything done for the picture as it is now. */
function drawn(): Stroke[] {
  strokes.length = 0;
  const parts = { stage, state, photos: new Photos(() => undefined) };
  aim(parts);
  picture(parts);
  return [...strokes];
}

/** Runs on for `ms`, with nothing swaying. */
function run(ms: number): void {
  for (const end = now + ms; now < end; now += 16) director.advance(now);
}

/** Where everything filled with `paint` is, across the picture. */
const across = (paint: string, what = "fill", all = drawn()): number[] =>
  all
    .filter((one) => one.paint === paint && one.what.startsWith(what))
    .map(({ x }) => Math.round(x));

/** Where there is a light on: the bulbs over the path, the windows, and the glow of the porch. */
function alight() {
  const all = drawn();
  const bulbs = across("#fff0c4", "arc", all);
  return {
    left: bulbs.filter((x) => x < stage.centre),
    windows: all
      .filter(
        ({ what, paint }) =>
          what.startsWith("fillRect") &&
          paint.includes(`[0,"${PAPER.warm}"],[1,"${PAPER.warmLow}"]`),
      )
      .map(({ x }) => Math.round(x)),
    right: bulbs.filter((x) => x > stage.centre),
    porch: all.some(({ paint }) => paint.includes("rgba(255,190,100,.34)")),
  };
}

beforeEach(() => (now = 1000));

describe("a house with nobody home yet", () => {
  const theirs: Partial<HouseView> = { letters: "DR", accent: "#C0503A" };

  it("has no light on, in its windows, over its path or on its porch", () => {
    open({}, { ...theirs, lit: false });
    expect(alight()).toEqual({
      left: [],
      windows: [],
      right: [],
      porch: false,
    });
    // The bulbs hang there, unlit.
    expect(across("#5d4f70", "arc")).toHaveLength(24);
    open({}, theirs);
    expect(across("#5d4f70", "arc")).toEqual([]);
    const { left, windows, right, porch } = alight();
    expect(porch).toBe(true);
    // Every window but the dark one, and both strings of six on each side.
    expect([left, windows, right].map(({ length }) => length)).toEqual([
      12, 14, 12,
    ]);
  });

  it("wakes from left to right, one light after another, and ends as one that always was", () => {
    open({}, theirs);
    const always = drawn();
    open({}, { ...theirs, lit: false });
    director.show({ ...FRAPP_HOUSE, ...theirs });
    const order: string[] = [];
    const on: Record<"left" | "windows" | "right", number[]> = {
      left: [],
      windows: [],
      right: [],
    };
    for (let i = 0; i < 90; i++) {
      run(32);
      const next = alight();
      for (const where of ["left", "windows", "right"] as const) {
        const fresh = next[where].filter((x) => !on[where].includes(x));
        // What has just come on is further along than all that was on already.
        for (const x of fresh)
          expect(x).toBeGreaterThan(Math.max(0, ...on[where]));
        if (fresh.length) order.push(where);
        on[where] = next[where];
      }
    }
    const [first, last] = [order.indexOf("windows"), order.indexOf("right")];
    expect(order.slice(0, first).every((where) => where === "left")).toBe(true);
    expect(order.lastIndexOf("windows")).toBeLessThan(last);
    expect(order.at(-1)).toBe("right");
    expect(director.tweens.busy).toBe(false);
    expect(drawn()).toEqual(always);
  });

  it("is lit at once when motion is reduced", () => {
    open({}, theirs);
    const always = drawn();
    open({}, { ...theirs, lit: false });
    stage.reduced = true;
    director.show({ ...FRAPP_HOUSE, ...theirs });
    expect(director.tweens.busy).toBe(false);
    expect(drawn()).toEqual(always);
  });

  it("is as it was left when its page is told what else to show", () => {
    open({}, { ...theirs, lit: false });
    director.show({ ...FRAPP_HOUSE, ...theirs });
    run(1200);
    const half = state.awake;
    director.show({ ...FRAPP_HOUSE, ...theirs, name: "Delta Rho" });
    expect(state.awake).toBe(half);
    run(1600);
    expect(state.awake).toBe(1);
  });
});

describe("the setting of the house", () => {
  const ROOM: Partial<HouseView> = {
    place: "room",
    light: 1,
    frames: true,
    things: ["rug", "chairs", "mantel", "lamp"],
  };

  it.each([
    { name: "the street", view: {}, screen: COMPUTER },
    { name: "the street beside words", view: {}, screen: BESIDE_WORDS },
    { name: "a room", view: ROOM, screen: COMPUTER },
  ])("is the app's own where nothing is said, on $name", ({ view, screen }) => {
    open({}, view, screen);
    const [own, eye, was] = [drawn(), { ...stage.eye }, { ...state }];
    const said: HouseSetting = {
      windows: { dark: [4, 9], company: [5, 6, 12] },
      moon: 0,
      shade: 1,
      far: false,
      shown: 1,
    };
    open(said, view, screen);
    expect(drawn()).toEqual(own);
    expect(stage.eye).toEqual(eye);
    expect({ ...state }).toEqual({ ...was, setting: said });
  });

  it("outlives the view it came with", () => {
    const setting: HouseSetting = { pair: "left" };
    open(setting);
    director.show({ ...FRAPP_HOUSE, letters: "LM" });
    expect(state.letters).toBe("LM");
    expect(state.setting).toBe(setting);
  });

  it("has the windows a page asks for dark, and people in the ones it asks for", () => {
    const people = () => across("#6a3a3c", "ellipse").length;
    open({}, { letters: "DR" });
    const [{ windows: own }, company] = [alight(), people()];
    // Two in a wide window, and one in a narrow one.
    expect(company).toBe(5);
    open({ windows: { dark: [1, 11], company: [3, 8] } }, { letters: "DR" });
    expect(alight().windows).toHaveLength(own.length - 1);
    expect(people()).toBe(4);
    open({ windows: { company: [] } }, { letters: "DR" });
    expect(alight().windows).toEqual(own);
    expect(people()).toBe(0);
  });

  it("has no moon on a night without one", () => {
    open();
    expect(across(MOON)).not.toHaveLength(0);
    open({ moon: null });
    expect(across(MOON)).toHaveLength(0);
  });

  it("has the moon hang as much lower as a page asks", () => {
    const moon = (setting: HouseSetting) => {
      open(setting);
      const { x, y } = drawn().find(({ paint }) => paint === MOON)!;
      return { x, y };
    };
    const { x, y } = moon({});
    expect(moon({ moon: 40 })).toEqual({ x, y: y + 40 });
  });

  it("has a pool of dark on the floor of a room seen from far back, round where its words are", () => {
    const pools = (setting: HouseSetting) => {
      open(setting, ROOM);
      return drawn().filter(({ paint }) => paint.includes(POOL));
    };
    expect(pools({})).toEqual([]);
    const [pool, ...more] = pools({ far: true });
    expect(more).toEqual([]);
    expect(pool!.what).toMatch(/^fillRect -430 -430 860 860 /);
    expect(pool!.x + 430).toBe(stage.centre);
    const words = stage.height - state.frame.bottom;
    expect(pool!.y).toBeLessThan(words);
    expect(pool!.y + 860 * 0.42).toBeGreaterThan(words);
  });

  it("has less dark beside the words, and nowhere else", () => {
    const beside = (shade?: number) => {
      open({ shade }, {}, BESIDE_WORDS);
      return drawn();
    };
    const [own, less] = [beside(), beside(0.5)];
    const changed = own.flatMap((stroke, i) =>
      stroke.what === less[i]?.what ? [] : [[stroke.what, less[i]?.what]],
    );
    const { height } = BESIDE_WORDS;
    expect(changed).toEqual([
      [`fillRect 0 0 630 ${height} at 1`, `fillRect 0 0 630 ${height} at 0.5`],
    ]);
  });
});

describe("two houses next to each other", () => {
  const theirs: Partial<HouseView> = { letters: "LM" };

  it.each([
    { pair: "left", tree: -1 },
    { pair: "right", tree: 1 },
  ] as const)(
    "have a tree only on the outside: the $pair one",
    ({ pair, tree }) => {
      open({}, theirs);
      expect(across(TRUNK)).toHaveLength(2);
      open({ pair }, theirs);
      const [trunk, ...more] = across(TRUNK);
      expect(more).toEqual([]);
      const [middle] = stage.project([MIDDLE, 0, -46]);
      expect(Math.sign((trunk ?? 0) - middle)).toBe(tree);
    },
  );

  it("have nothing that shows where the one picture ends and the other starts", () => {
    const shown = () => {
      const all = drawn();
      return {
        moon: across(MOON, "fill", all).length > 0,
        leaves: across(NEAR_LEAVES, "fill", all).length > 0,
        edges: all.some(({ paint }) => paint.includes(EDGES)),
        cut: all.some(({ paint }) => paint === "rgba(255,238,214,0.08)"),
      };
    };
    open({}, theirs);
    expect(shown()).toEqual({
      moon: true,
      leaves: true,
      edges: true,
      cut: true,
    });
    open({ pair: "left" }, theirs);
    expect(shown()).toEqual({
      moon: false,
      leaves: false,
      edges: false,
      cut: false,
    });
  });
});
