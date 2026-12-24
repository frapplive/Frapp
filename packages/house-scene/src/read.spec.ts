import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { aim } from "./camera";
import { Director } from "./director";
import { Stage } from "./draw/stage";
import { picture } from "./picture";
import { Photos } from "./room/photos";
import { SceneState } from "./state";
import { FRAPP_HOUSE, type HouseFrame, type HouseView } from "./view";

type Matrix = [number, number, number, number, number, number];
/** Some letters where they were drawn, with the paper round them: its edges on the screen, and how plain it is to see. */
type Written = {
  text: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
  alpha: number;
};

/** A canvas that draws nothing, and says where everything written on it went. */
function reader(): { ctx: CanvasRenderingContext2D; written: Written[] } {
  const written: Written[] = [];
  let at: Matrix = [1, 0, 0, 1, 0, 0];
  const kept: { at: Matrix; own: Record<string, unknown> }[] = [];
  const by = ([a, b, c, d, e, f]: Matrix) => {
    const [A, B, C, D, E, F] = at;
    at = [
      A * a + C * b,
      B * a + D * b,
      A * c + C * d,
      B * c + D * d,
      A * e + C * f + E,
      B * e + D * f + F,
    ];
  };
  const gradient = { addColorStop: () => {} };
  let own: Record<string, unknown> = { globalAlpha: 1, textAlign: "left" };
  const size = () => Number(/([\d.]+)px/.exec(String(own.font))?.[1]);
  // Figtree's capitals are about two thirds as wide as they are set.
  const wide = (text: string) => text.length * size() * 0.66;
  // A flag's own edges are this far from its letter, and a frame's a little further.
  const ROUND = 0.6;
  const does: Record<string, unknown> = {
    save: () => kept.push({ at, own: { ...own } }),
    restore: () => {
      const last = kept.pop();
      if (last) ({ at, own } = last);
    },
    translate: (x: number, y: number) => by([1, 0, 0, 1, x, y]),
    scale: (x: number, y: number) => by([x, 0, 0, y, 0, 0]),
    rotate: (t: number) =>
      by([Math.cos(t), Math.sin(t), -Math.sin(t), Math.cos(t), 0, 0]),
    setTransform: (...to: Matrix) => (at = to),
    measureText: (text: string) => ({ width: wide(text) }),
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    createPattern: () => null,
    createImageData: () => ({ data: [] }),
    fillText: (text: string, x: number, y: number) => {
      const left = own.textAlign === "center" ? x - wide(text) / 2 : x;
      const round = size() * ROUND;
      const corners = [left - round, left + wide(text) + round]
        .flatMap((across) => [
          [across, y + round],
          [across, y - size() * 0.72 - round],
        ])
        .map(([across = 0, down = 0]) => [
          at[0] * across + at[2] * down + at[4],
          at[1] * across + at[3] * down + at[5],
        ]);
      const [xs, ys] = [0, 1].map((i) => corners.map((one) => one[i] ?? 0));
      written.push({
        text,
        left: Math.min(...(xs ?? [])),
        right: Math.max(...(xs ?? [])),
        top: Math.min(...(ys ?? [])),
        bottom: Math.max(...(ys ?? [])),
        alpha: own.globalAlpha as number,
      });
    },
  };
  const ctx = new Proxy(does, {
    get: (target, key: string) => target[key] ?? own[key] ?? (() => {}),
    set: (_target, key: string, value) => {
      own[key] = value;
      return true;
    },
  });
  return { ctx: ctx as never, written };
}

beforeAll(() => {
  const nothing = class {
    constructor() {
      return new Proxy({}, { get: () => () => {} });
    }
  };
  vi.stubGlobal("Path2D", nothing);
  vi.stubGlobal("document", {
    createElement: () => ({ getContext: () => reader().ctx }),
  });
});
afterAll(() => vi.unstubAllGlobals());

/** How far in the buttons in the corners come, as both apps say it. */
const corners = 56;
type Window = { width: number; height: number; frame: HouseFrame };
/** A phone's window with so much of it over the words, under a clock or not. */
const phone = (width: number, free: number, top: number): Window => ({
  width,
  height: 844,
  frame: { top, right: 0, bottom: 844 - top - free, left: 0, corners },
});
/** Every phone, from a small one with its keyboard up in a browser to a large one at rest. */
const WINDOWS: Window[] = [320, 360, 375, 390, 440].flatMap((width) =>
  [0, 47].flatMap((top) =>
    Array.from({ length: 24 }, (_, i) => phone(width, 92 + i * 17, top)),
  ),
);
/** On their side, with and without a keyboard, where the words are beside the house. */
const ACROSS: Window[] = [
  [844, 390, 200],
  [844, 390, 0],
  [932, 430, 210],
  [1024, 768, 398],
  [1180, 820, 0],
].map(([width = 0, height = 0, keyboard = 0]) => {
  const round = keyboard ? 12 : 40;
  return {
    width,
    height,
    frame: {
      top: round,
      right: 40,
      bottom: keyboard + round,
      left: 408,
      corners: 60,
    },
  };
});

/** Everything written in the picture of `view`, once nothing in it moves. */
function read({ width, height, frame }: Window, view: HouseView): Written[] {
  const { ctx, written } = reader();
  const stage = new Stage(ctx, "Figtree");
  const free = width - frame.left - frame.right;
  Object.assign(stage, {
    width,
    height,
    density: 1,
    half: free / 2,
    centre: frame.left + free / 2,
    unit:
      free < 600
        ? Math.min(free / 390, 1.15)
        : Math.min(Math.max(Math.min(free / 390, height / 462), 1), 2.4),
    time: 60,
    elapsed: 1,
  });
  const state = Object.assign(new SceneState(), { frame });
  const parts = { stage, state, photos: new Photos(() => {}) };
  new Director(
    stage,
    state,
    () => {},
    () => false,
  ).show(view);
  state.accent = view.accent;
  aim(parts);
  picture(parts);
  return written.filter(({ alpha }) => alpha > 0.02);
}

/** What of it is cut by an edge of the part that is free, or under a button. */
const cut = ({ width, height, frame }: Window, all: Written[]) => {
  const words = height - frame.bottom;
  const [from, to] = [frame.left, width - frame.right];
  const { top: clock, corners: button = 0 } = frame;
  return all.filter(({ left, right, top, bottom }) => {
    if (bottom <= clock || top >= words) return false;
    if (top < clock || bottom > words || left < from || right > to) return true;
    // Words down the side have the corner on theirs to themselves.
    const under = right > to - button || (!frame.left && left < from + button);
    return top < clock + button && under;
  });
};

const NAMES = [
  "",
  "Omega Tau Zeta",
  "Zeta",
  "Kappa Tau Gamma Fraternity International",
];
const wall: HouseView = { ...FRAPP_HOUSE, place: "room", light: 0.25 };
const you = { initials: "CC", photo: null, waiting: false };
const plaque = { title: "Epsilon Chi", line: "Est. 1919" };
const people = Array.from({ length: 12 }, (_, i) => ({
  id: `p${i}`,
  initials: "AB",
  photo: null,
}));
const STEPS: Record<string, (name: string) => HouseView> = {
  "its organization": (name) => ({ ...wall, name, look: "name" }),
  "its chapter": (name) => ({ ...wall, name, plaque, look: "wall" }),
  "its school": (name) => ({
    ...wall,
    name,
    plaque,
    school: "Cyprus-Rhodes University",
    look: "wall",
  }),
  "its organization again": (name) => ({
    ...STEPS["its school"]!(name),
    look: "name",
  }),
  "your name": (name) => ({ ...STEPS["its school"]!(name), you, look: "you" }),
  "your name, at an invite": (name) => ({
    ...STEPS["its school"]!(name),
    people,
    frames: true,
    you,
    look: "you",
  }),
};

describe("while something is typed", () => {
  it.each(Object.entries(STEPS))(
    "has every letter on the wall whole and clear of the corners, or none of it: %s",
    (_step, view) => {
      const sliced: object[] = [];
      for (const window of [...WINDOWS, ...ACROSS])
        for (const name of NAMES) {
          const [first] = cut(window, read(window, view(name)));
          if (first) sliced.push({ ...window, name, first });
        }
      expect(sliced.slice(0, 4)).toEqual([]);
    },
  );
});

describe("a chapter's own house", () => {
  it.each(["street", "porch"] as const)(
    "has its letters whole, or out of the picture: %s",
    (place) => {
      const sliced: object[] = [];
      let whole = 0;
      for (const window of [...WINDOWS, ...ACROSS]) {
        const all = read(window, { ...FRAPP_HOUSE, place, letters: "KTG" });
        const [first] = cut(window, all);
        if (first) sliced.push({ ...window, first });
        else whole += all.length;
      }
      expect(sliced.map((s) => JSON.stringify(s))).toEqual([]);
      expect(whole).toBeGreaterThan(0);
    },
  );
});
