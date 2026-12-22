import { contrastRatio, parseHex } from "@repo/color";

/**
 * The chapter house (#8609): the front of a real house at dusk, drawn on
 * sign-in, invites, bids, founding, Welcome back, the bid email and the
 * picture a join link previews with. One drawing, worked out here as plain
 * shapes, so web, the phone, the email and the link picture only paint it
 * and can't drift.
 *
 * Every part has a fixed place. A bigger chapter lights more windows; it
 * never adds one, so nothing can move, grow or overlap (`house.spec.ts`
 * checks that no two parts touch). Your window is the one beside the door.
 * The house carries counts only: no faces, no names.
 */

/** One of the chapter's classes, oldest first, as `GET /v1/house` lists them. */
export type HouseClass = { id: string; name: string };

/**
 * One member of the house with the names taken off, as the API sends it to
 * someone outside the chapter (`InviteHouseRoomDto`).
 */
export type AnonymousHouseRoom = {
  id: string;
  initials: string;
  avatar_url: string | null;
  pledge_class_id: string | null;
  joined_at: string;
};

/** The house with the names taken off (`InviteHouseDto`). */
export type AnonymousHouse = {
  classes: HouseClass[];
  members: AnonymousHouseRoom[];
  invited_pending: number;
};

/** What the house is lit from. */
export type HouseCounts = {
  /** Members home, you included once you are in. */
  home: number;
  /** Everyone there is a place for: home, plus invites and bids still out. */
  total: number;
  /** Your window: lit (`home`), kept dark for you (`seat`), or nobody's. */
  yours: "home" | "seat" | null;
  /** Members who moved in since you last looked, ringed in `newFaces`. */
  arrived?: number;
};

/**
 * The house someone with an invite sees: the members home, and your window
 * kept for you. A link that isn't one of the invites still waiting has no
 * place in their count, so yours is added.
 */
export function seatCounts({
  members,
  invited_pending,
}: {
  members: readonly unknown[];
  invited_pending: number;
}): HouseCounts {
  const home = members.length;
  return {
    home,
    total: home + Math.max(1, invited_pending),
    yours: "seat",
  };
}

/** The house on founding day, before the chapter exists: you, and no one else. */
export const FOUNDER_COUNTS: HouseCounts = Object.freeze({
  home: 1,
  total: 1,
  yours: "home",
});

/**
 * - `lit`: the lights come on, one window at a time, and stay on.
 * - `arriving`: the same, with yours last and a ring round it.
 * - `newFaces`: the same, with the members who moved in since last and ringed.
 * - `greyed`: a link or a bid that no longer works: no light, no colour.
 * - `empty`: dark, with a plain ring where the chapter's mark goes.
 * - `lightsOn`: Frapp's own house on sign-in: every window lit, no mark.
 */
export type HouseState =
  "lit" | "arriving" | "newFaces" | "greyed" | "empty" | "lightsOn";

export const HOUSE_STATES: readonly HouseState[] = [
  "lit",
  "arriving",
  "newFaces",
  "greyed",
  "empty",
  "lightsOn",
];

/** The drawing's own size. It is always scaled as one piece. */
export const HOUSE_SIZE = { width: 360, height: 250 } as const;

/**
 * The least height an onboarding frame draws the house at. Below it the
 * house is too small to read as one, so it steps aside for the words.
 */
export const HOUSE_SMALLEST = 96;

export type HouseBox = { x: number; y: number; width: number; height: number };

const box = (
  x: number,
  y: number,
  width: number,
  height: number,
): HouseBox => ({ x, y, width, height });

/** A window's glass, from its middle and its top. */
const pane = (x: number, y: number, width: number, height: number) =>
  box(x - width / 2, y, width, height);

/**
 * Where everything that could collide stands. `windows[YOUR_WINDOW]` is
 * yours, beside the door.
 */
export const HOUSE_PLACES = {
  walls: box(38, 104, 284, 124),
  windows: [
    // The two dormers in the roof.
    pane(88, 72, 12, 15),
    pane(272, 72, 12, 15),
    // Upstairs.
    pane(60, 118, 17, 26),
    pane(94, 118, 17, 26),
    pane(146, 118, 13, 26),
    pane(180, 118, 17, 26),
    pane(214, 118, 13, 26),
    pane(266, 118, 17, 26),
    pane(300, 118, 17, 26),
    // The ground floor.
    pane(60, 166, 17, 32),
    pane(94, 166, 17, 32),
    pane(146, 166, 13, 32),
    pane(266, 166, 17, 32),
    pane(300, 166, 17, 32),
    pane(214, 166, 13, 32),
  ],
  columns: [130, 161, 199, 230].map((x) => box(x - 3.5, 110, 7, 108)),
  door: box(166, 164, 28, 58),
  /** The porch's roof, with the chapter's mark in it. */
  pediment: box(116.5, 54.5, 127, 51.5),
  mark: box(169.5, 73.5, 21, 21),
} as const;

export const YOUR_WINDOW = 14;

/** How far a window's ring reaches past its glass; the sill is inside it. */
export const HOUSE_RING = { side: 4.9, top: 4.9, bottom: 7.9 } as const;

/** The order the lights come on in: scattered, and always the same. */
const LIGHT_ORDER = [7, 2, 11, 4, 13, 0, 9, 5, 14, 1, 8, 12, 3, 10, 6] as const;

/** How many of `windows` are lit for `home` of `total` people. */
function windowsLit(windows: number, home: number, total: number): number {
  if (home <= 0) return 0;
  const share = (windows * home) / Math.max(total, home, windows);
  // The last window waits until everyone is home.
  const most = home < total ? windows - 1 : windows;
  return Math.min(most, Math.max(1, Math.round(share)));
}

export type HouseWindows = {
  /** The lit windows, in the order they come on. */
  lit: readonly number[];
  /** The windows ringed in the chapter's colour. */
  ringed: readonly number[];
};

/** Which windows are lit and which are ringed. */
export function houseWindows(
  state: HouseState,
  counts: HouseCounts | null,
): HouseWindows {
  if (state === "lightsOn") return { lit: LIGHT_ORDER, ringed: [] };
  const seat = counts?.yours === "seat" ? [YOUR_WINDOW] : [];
  if (state === "greyed" || state === "empty" || !counts)
    return { lit: [], ringed: [] };
  const mine = counts.yours === "home" && counts.home > 0;
  // Yours is counted on its own, so the others hold still when you join.
  const own = counts.yours === null ? 0 : 1;
  const others = LIGHT_ORDER.filter(
    (place) => counts.yours === null || place !== YOUR_WINDOW,
  );
  const theirs = others.slice(
    0,
    windowsLit(others.length, counts.home - (mine ? 1 : 0), counts.total - own),
  );
  const lit = mine ? [YOUR_WINDOW, ...theirs] : theirs;
  if (state === "arriving") {
    return {
      // Yours comes on last.
      lit: mine ? [...theirs, YOUR_WINDOW] : theirs,
      ringed: mine ? [YOUR_WINDOW] : seat,
    };
  }
  if (state === "newFaces") {
    const arrived = Math.max(0, counts.arrived ?? 0);
    return {
      lit,
      ringed: [...(arrived > 0 ? theirs.slice(-arrived) : []), ...seat],
    };
  }
  return { lit, ringed: seat };
}

/* The drawing ------------------------------------------------------------ */

/** A gradient, in the box of the shape it fills. */
export type HouseGradient = {
  id: string;
  kind: "down" | "across" | "round";
  stops: readonly { at: number; color: string; opacity?: number }[];
};

/**
 * A shape's colour: a fixed one, a gradient by id, or the chapter's own
 * colour, which each renderer has its own way to read.
 */
export type HousePaint = `#${string}` | { gradient: string } | "accent";

export type HouseShape = {
  d: string;
  fill?: HousePaint;
  stroke?: HousePaint;
  strokeWidth?: number;
  opacity?: number;
};

/** Shapes that show and move together, back to front. */
export type HouseLayer = {
  key: string;
  shapes: readonly HouseShape[];
  /** When it comes on, or null for what is always there. */
  motion: HouseMotion | null;
};

/** `light` comes on as a bulb does, `ring` fades in, `breathe` waits for you. */
export type HouseMotion = {
  kind: "light" | "ring" | "breathe";
  /** ms after the house is drawn. */
  delay: number;
};

/** The house's timing, in ms. */
export const HOUSE_TIMING = {
  /** Before the first light. */
  lead: 250,
  /** Between one window and the next. */
  stagger: 70,
  /** One light coming on. */
  light: 600,
  /** A ring fading in. */
  ring: 450,
  /** One breath of the window kept for you. */
  breathe: 2400,
} as const;

/** A light coming on: up, nearly out, then on. `at` runs 0 to 1. */
export const HOUSE_FLICKER = {
  at: [0, 0.35, 0.5, 1],
  opacity: [0, 0.6, 0.15, 1],
} as const;

/** How dim your window's ring gets between breaths. */
export const HOUSE_BREATH = 0.6;

export type HouseDrawing = {
  gradients: readonly HouseGradient[];
  /** Back to front. */
  layers: readonly HouseLayer[];
  /** Whether the chapter's mark stands in the pediment, at `HOUSE_PLACES.mark`. */
  mark: boolean;
  /** How long until the last light and ring are on, in ms. */
  duration: number;
};

const n = (value: number) => Math.round(value * 100) / 100;

/** A box as a path, its corners rounded by `r`. */
function rect({ x, y, width: w, height: h }: HouseBox, r = 0): string {
  if (r === 0) return `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`;
  const corner = (dx: number, dy: number) =>
    `a${r} ${r} 0 0 1 ${n(dx)} ${n(dy)}`;
  return (
    `M${n(x + r)} ${n(y)}h${n(w - 2 * r)}${corner(r, r)}v${n(h - 2 * r)}` +
    `${corner(-r, r)}h${n(2 * r - w)}${corner(-r, -r)}v${n(2 * r - h)}${corner(r, -r)}Z`
  );
}

const ellipse = (cx: number, cy: number, rx: number, ry = rx) =>
  `M${n(cx - rx)} ${n(cy)}a${rx} ${ry} 0 1 0 ${n(2 * rx)} 0a${rx} ${ry} 0 1 0 ${n(-2 * rx)} 0Z`;

const grow = (
  { x, y, width, height }: HouseBox,
  side: number,
  top = side,
  bottom = side,
) => box(x - side, y - top, width + side * 2, height + top + bottom);

/** The glazing bars: one down, one across. */
const bars = ({ x, y, width, height }: HouseBox) =>
  `M${n(x + width / 2)} ${n(y)}v${n(height)}M${n(x)} ${n(y + height / 2)}h${n(width)}`;

/** The colours, at dusk and with the lights and the colour gone. */
const DUSK = {
  wall: ["#2b2731", "#211e27"],
  roof: ["#211e28", "#17151c"],
  chimney: "#37313f",
  stone: ["#6a6272", "#4c4655"],
  trim: "#4a4452",
  glass: "#121016",
  shrub: "#1b2a22",
} as const;
const GREY = {
  wall: ["#1d1c20", "#1a191d"],
  roof: ["#19181c", "#141316"],
  chimney: "#242328",
  stone: ["#38373c", "#2c2b30"],
  trim: "#302f34",
  glass: "#141317",
  shrub: "#1b1b1e",
} as const;
const WARM = ["#ffdf9b", "#e2a04a"] as const;
/** A greyed house's door and mark. */
export const HOUSE_GREY_MARK = { fill: "#3a393e", text: "#8a898e" } as const;

const NOTHING_LIT: HouseWindows = { lit: [], ringed: [] };

/** The house, ready to paint. */
export function drawHouse(
  state: HouseState,
  counts: HouseCounts | null,
  /** What was lit and ringed a moment ago, so only what is new comes on. */
  before: HouseWindows = NOTHING_LIT,
): HouseDrawing {
  const { windows, columns, walls, mark } = HOUSE_PLACES;
  const grey = state === "greyed";
  const plain = state === "empty" || state === "lightsOn" || (!grey && !counts);
  const look = grey ? GREY : DUSK;
  const { lit, ringed } = houseWindows(state, counts);
  const anyLight = lit.length > 0;
  const mine = state !== "lightsOn" && counts?.yours === "home";

  const down = (id: string, [from, to]: readonly [string, string]) => ({
    id,
    kind: "down" as const,
    stops: [
      { at: 0, color: from },
      { at: 1, color: to },
    ],
  });
  const gradients: HouseGradient[] = [
    down("wall", look.wall),
    down("roof", look.roof),
    { ...down("stone", look.stone), kind: "across" },
    down("warm", WARM),
    {
      id: "sheen",
      kind: "down",
      stops: [
        { at: 0, color: "#ffffff", opacity: 0.35 },
        { at: 1, color: "#ffffff", opacity: 0 },
      ],
    },
    {
      id: "path",
      kind: "down",
      stops: [
        { at: 0, color: "#ffcf80", opacity: 0.34 },
        { at: 1, color: "#ffcf80", opacity: 0 },
      ],
    },
    {
      id: "glow",
      kind: "round",
      stops: [
        { at: 0, color: "#ffc46e", opacity: 0.2 },
        { at: 1, color: "#ffc46e", opacity: 0 },
      ],
    },
  ];
  const wall = { gradient: "wall" };
  const stone = { gradient: "stone" };
  const trim = look.trim;
  const cap = look.stone[0];

  // Timing: the windows first, then the ones the state is about.
  const newlyRinged = ringed.filter((place) => !before.ringed.includes(place));
  const late = newlyRinged.filter((place) => lit.includes(place));
  const early = lit.filter(
    (place) => !late.includes(place) && !before.lit.includes(place),
  );
  const start = before.lit.length > 0 ? 0 : HOUSE_TIMING.lead;
  const lateStart =
    early.length > 0
      ? start + (early.length - 1) * HOUSE_TIMING.stagger + HOUSE_TIMING.light
      : start;
  const lightOf = (place: number): HouseMotion | null => {
    if (late.includes(place)) return { kind: "light", delay: lateStart };
    const turn = early.indexOf(place);
    return turn < 0
      ? null
      : { kind: "light", delay: start + turn * HOUSE_TIMING.stagger };
  };
  /** What the lights throw on the ground: on with the first of them. */
  const thrown: HouseMotion | null =
    before.lit.length > 0 ? null : { kind: "light", delay: start };

  const layers: HouseLayer[] = [];
  const add = (
    key: string,
    shapes: readonly HouseShape[],
    motion: HouseMotion | null = null,
  ) => layers.push({ key, shapes, motion });

  if (anyLight)
    add(
      "glow",
      [{ d: ellipse(180, 150, 200, 120), fill: { gradient: "glow" } }],
      thrown,
    );

  add("house", [
    // The chimneys, standing behind the roof: lighter than it, so they show
    // against the wash.
    ...[66, 280].flatMap((x): HouseShape[] => [
      { d: rect(box(x, 36, 14, 40)), fill: look.chimney },
      { d: rect(box(x - 2, 33, 18, 5), 1), fill: trim },
    ]),
    { d: "M28 100L60 50H300L332 100Z", fill: { gradient: "roof" } },
    { d: "M60 50H300", stroke: trim, strokeWidth: 1.5 },
    // The dormers.
    ...[88, 272].flatMap((x): HouseShape[] => [
      {
        d: `M${x - 12} 94V70L${x} 59L${x + 12} 70V94Z`,
        fill: look.wall[0],
      },
      {
        d: `M${x - 14.5} 71L${x} 57.5L${x + 14.5} 71`,
        stroke: trim,
        strokeWidth: 2.2,
      },
    ]),
    { d: rect(walls), fill: wall },
    { d: rect(box(32, 98, 296, 6), 1.5), fill: trim },
    { d: rect(box(38, 153, 284, 2)), fill: trim, opacity: 0.55 },
    // The porch, in shade.
    { d: rect(box(126, 104, 108, 118)), fill: "#000000", opacity: 0.2 },
    // Every window, dark.
    ...windows.flatMap((glass, place): HouseShape[] => [
      { d: rect(grow(glass, 1.8), 1.5), fill: trim },
      { d: rect(glass), fill: look.glass },
      { d: bars(glass), stroke: "#2c2833", strokeWidth: 1, opacity: 0.7 },
      ...(place > 1
        ? [
            {
              d: rect(
                box(
                  glass.x - 3.5,
                  glass.y + glass.height + 1.8,
                  glass.width + 7,
                  2.6,
                ),
                1,
              ),
              fill: trim,
            },
          ]
        : []),
    ]),
    // The door in its arch.
    { d: "M166 222V178a14 14 0 0 1 28 0V222Z", fill: trim },
    { d: "M169 178a11 11 0 0 1 22 0Z", fill: look.glass },
    {
      d: rect(box(169, 180, 22, 42)),
      fill: grey ? HOUSE_GREY_MARK.fill : "accent",
    },
    {
      d: "M173 185h6v13h-6ZM181 185h6v13h-6ZM173 202h6v15h-6ZM181 202h6v15h-6Z",
      fill: "#000000",
      opacity: 0.16,
    },
    { d: ellipse(188, 201, 1.2), fill: "#ffffff", opacity: grey ? 0.25 : 0.8 },
    // The columns, with their caps and feet, and the porch's roof on them.
    ...columns.flatMap((column): HouseShape[] => [
      { d: rect(column), fill: stone },
      { d: rect(box(column.x - 2, 106, 11, 4)), fill: cap },
      { d: rect(box(column.x - 2, 218, 11, 4)), fill: cap },
    ]),
    { d: rect(box(120, 99, 120, 7), 1), fill: cap },
    {
      d: "M118 99L180 56L242 99Z",
      fill: look.wall[0],
      stroke: cap,
      strokeWidth: 3,
    },
    ...(plain
      ? [{ d: ellipse(180, 84, 8), stroke: cap, strokeWidth: 2 }]
      : [
          {
            d: ellipse(180, 84, mark.width / 2),
            fill: grey ? HOUSE_GREY_MARK.fill : ("accent" as const),
          },
        ]),
    { d: rect(box(118, 222, 124, 6), 1), fill: cap },
    { d: rect(box(152, 228, 56, 4)), fill: trim },
    // The shrubs along the walls, and the ground.
    ...(
      [
        [48, 12],
        [72, 14],
        [98, 12],
        [262, 12],
        [288, 14],
        [312, 12],
      ] as const
    ).map(([x, r]): HouseShape => ({
      d: `M${x - r} 232a${r} ${n(r * 0.95)} 0 0 1 ${r * 2} 0Z`,
      fill: look.shrub,
    })),
    { d: rect(box(8, 231.5, 344, 2), 1), fill: trim, opacity: 0.6 },
  ]);

  if (anyLight)
    add(
      "door-light",
      [
        { d: "M169 178a11 11 0 0 1 22 0Z", fill: { gradient: "warm" } },
        { d: "M168 234H192L216 250H144Z", fill: { gradient: "path" } },
      ],
      thrown,
    );

  for (const place of [...lit].sort((a, b) => a - b)) {
    const glass = windows[place]!;
    const yours = mine && place === YOUR_WINDOW;
    add(
      `window-${place}`,
      [
        ...(yours
          ? [
              { d: rect(glass), fill: "accent" as const },
              { d: rect(glass), fill: { gradient: "sheen" } },
            ]
          : [{ d: rect(glass), fill: { gradient: "warm" } }]),
        {
          d: bars(glass),
          stroke: yours ? "#2c2833" : "#7a5524",
          strokeWidth: 1,
          opacity: 0.7,
        },
      ],
      lightOf(place),
    );
  }

  for (const place of ringed) {
    const seat = counts?.yours === "seat" && place === YOUR_WINDOW;
    add(
      `ring-${place}`,
      [
        {
          d: rect(grow(windows[place]!, 4, 4, 7), 3),
          stroke: "accent",
          strokeWidth: 1.8,
        },
      ],
      seat
        ? { kind: "breathe", delay: early.length > 0 ? lateStart : 0 }
        : newlyRinged.includes(place)
          ? { kind: "ring", delay: lateStart + HOUSE_TIMING.light / 2 }
          : null,
    );
  }

  const duration = layers.reduce(
    (most, { motion }) =>
      motion === null || motion.kind === "breathe"
        ? most
        : Math.max(most, motion.delay + HOUSE_TIMING[motion.kind]),
    0,
  );
  return { gradients, layers, mark: !plain, duration };
}

/**
 * The house at rest as SVG markup, for a picture (the bid email, a join
 * link's preview). It leaves the letters of the mark to the caller, who
 * passes them as `over`, since a picture has its own way to set type.
 */
export function houseSvg(
  drawing: HouseDrawing,
  accent: string,
  {
    width = HOUSE_SIZE.width,
    margin = 0,
    ground = null,
    over = "",
  }: {
    /** The width to draw it at, `margin` included, in px. */
    width?: number;
    /** Space left round the house, in its own units. */
    margin?: number;
    /** A solid colour behind it. */
    ground?: string | null;
    over?: string;
  } = {},
): string {
  const w = HOUSE_SIZE.width + margin * 2;
  const h = HOUSE_SIZE.height + margin * 2;
  const quoted = (value: string) =>
    value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const paint = (value: HousePaint | undefined) =>
    value === undefined
      ? "none"
      : value === "accent"
        ? quoted(accent)
        : typeof value === "string"
          ? value
          : `url(#${value.gradient})`;
  const shape = (each: HouseShape) =>
    `<path d="${each.d}" fill="${paint(each.fill)}"` +
    (each.stroke
      ? ` stroke="${paint(each.stroke)}" stroke-width="${each.strokeWidth ?? 1}" stroke-linejoin="round"`
      : "") +
    (each.opacity === undefined ? "" : ` opacity="${each.opacity}"`) +
    "/>";
  const gradient = ({ id, kind, stops }: HouseGradient) => {
    const inner = stops
      .map(
        ({ at, color, opacity }) =>
          `<stop offset="${at}" stop-color="${color}"${opacity === undefined ? "" : ` stop-opacity="${opacity}"`}/>`,
      )
      .join("");
    return kind === "round"
      ? `<radialGradient id="${id}">${inner}</radialGradient>`
      : `<linearGradient id="${id}" x1="0" y1="0" x2="${kind === "across" ? 1 : 0}" y2="${kind === "down" ? 1 : 0}">${inner}</linearGradient>`;
  };
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${n(width)}" height="${n((width * h) / w)}" viewBox="${-margin} ${-margin} ${w} ${h}">` +
    `<defs>${drawing.gradients.map(gradient).join("")}</defs>` +
    (ground
      ? `<rect x="${-margin}" y="${-margin}" width="${w}" height="${h}" fill="${quoted(ground)}"/>`
      : "") +
    drawing.layers.map((layer) => layer.shapes.map(shape).join("")).join("") +
    over +
    "</svg>"
  );
}

/** The two colours the mark's letters come in: the app's text, and dark. */
export const HOUSE_MARK_INKS = { light: "#f5f5f5", dark: "#292109" } as const;

/**
 * The letters' colour on a chapter's own colour, where its derived palette
 * isn't known (an invite, a bid, a founder picking): whichever contrasts more.
 * Null for a value that isn't a colour.
 */
export function houseMarkInk(accent: string): string | null {
  const rgb = parseHex(accent);
  const light = parseHex(HOUSE_MARK_INKS.light);
  const dark = parseHex(HOUSE_MARK_INKS.dark);
  if (!rgb || !light || !dark) return null;
  return contrastRatio(light, rgb) >= contrastRatio(dark, rgb)
    ? HOUSE_MARK_INKS.light
    : HOUSE_MARK_INKS.dark;
}

/** What a screen reader hears for the house. */
export function houseLabel(
  state: HouseState,
  counts: HouseCounts | null,
): string {
  if (state === "lightsOn") return "A house with every light on";
  if (state === "empty" || state === "greyed" || !counts)
    return "A house with its lights off";
  return `The chapter's house: ${counts.home} of ${counts.total} are home`;
}
