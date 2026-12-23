/*
 * Where everything goes on the gym's bleachers, seen from the front: three
 * blocks of benches with a stair between them, and each row narrower, smaller
 * and darker than the one in front of it.
 */

export type Rect = {
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string;
};
type Shape = { d: string; fill: string };

/** One person's place. They fill up from the front and the middle. */
export type Seat = {
  /** 1 is the first to sit down. */
  number: number;
  x: number;
  /** The top of their bench. */
  y: number;
  /** How wide their head is. */
  size: number;
  /** Half the width of their shoulders. */
  reach: number;
};

type Plan = {
  width: number;
  stair: number;
  /** How much of the width each row back loses. */
  narrowing: number;
  /** Front to back: how big people are, and how many sit on each of the three benches. */
  rows: readonly (readonly [size: number, perBench: number])[];
};

const DARK = [0x14, 0x26, 0x2b];

/** A colour as it looks `row` rows back, where less light reaches. */
function shade(hex: string, row: number) {
  const k = 0.045 * row;
  const mixed = DARK.map((dark, i) => {
    const light = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
    return Math.round(light * (1 - k) + dark * k)
      .toString(16)
      .padStart(2, "0");
  });
  return `#${mixed.join("")}`;
}

const tenth = (n: number) => Math.round(n * 10) / 10;
const rect = (
  x: number,
  y: number,
  width: number,
  height: number,
  fill: string,
): Rect => ({
  x: tenth(x),
  y: tenth(y),
  width: tenth(width),
  height: tenth(height),
  fill,
});
const shape = (points: [number, number][], fill: string): Shape => ({
  d: `M${points.map(([x, y]) => `${tenth(x)} ${tenth(y)}`).join("L")}Z`,
  fill,
});

export function layOut({ width, stair, narrowing, rows }: Plan) {
  const [front] = rows[0]!;
  const last = rows.length;
  const rises = rows.map(([size]) => 1.63 * size + 3);
  const plank = rows.map(([size]) => 0.27 * size);
  const height = rises.reduce((sum, rise) => sum + rise, 0) + 0.8 * front + 8;
  // The top of each bench, front to back, and of the wall behind the last one.
  const tops = [height - 0.8 * front - 8];
  for (const rise of rises) tops.push(tops.at(-1)! - rise);
  const highest = tops[last]! + plank[last - 1]!;
  const top = (row: number) => Math.max(highest, tops[row]!);

  // What is where across a row. Half rows are the steps of the stairs.
  const across = (row: number) => {
    const wide = width * (1 - narrowing * row);
    const left = (width - wide) / 2;
    const gap = (stair * wide) / width;
    const bench = (wide - 2 * gap) / 3;
    return {
      left,
      right: width - left,
      gap,
      bench,
      benches: [left, left + bench + gap, left + 2 * (bench + gap)],
      stairs: [left + bench, left + 2 * bench + gap],
    };
  };
  const frontToBack = Array.from({ length: last + 1 }, (_, row) => row);
  const backToFront = [...frontToBack].reverse();

  const risers = rows.map((_, row) =>
    shape(
      [
        [across(row).left, tops[row]! + 1],
        [across(row + 1).left, top(row + 1)],
        [across(row + 1).right, top(row + 1)],
        [across(row).right, tops[row]! + 1],
      ],
      shade("#5d3c2b", row),
    ),
  );

  const stairs = [0, 1].map((side) => {
    const edge = (row: number) => across(row).stairs[side]!;
    const steps = rows.flatMap((_, row) =>
      [0, 0.5].flatMap((half) => {
        const y = tops[row]! - rises[row]! * half;
        if (y <= highest + 4) return [];
        return rect(
          edge(row + half) + 0.5,
          y,
          across(row + half).gap - 1,
          Math.max(1.6, plank[row]! * 0.42),
          shade(half ? "#b07d57" : "#cf9569", row),
        );
      }),
    );
    const bottom = tops[0]! + (height - tops[0]!) / 2;
    return {
      well: shape(
        [
          [edge(0), height],
          ...frontToBack.map((row): [number, number] => [edge(row), top(row)]),
          ...backToFront.map((row): [number, number] => [
            edge(row) + across(row).gap,
            top(row),
          ]),
          [edge(0) + stair, height],
        ],
        "#3c261d",
      ),
      steps: [
        ...steps,
        rect(edge(0), bottom, stair, height - bottom, "#8f5e3e"),
        rect(edge(0), bottom, stair, plank[0]! * 0.4, "#d59c70"),
      ],
    };
  });

  const leg = 0.24 * front;
  const legs = across(0).benches.flatMap((x) =>
    [x, x + across(0).bench - leg].map((at) =>
      rect(at, tops[0]!, leg, height - tops[0]!, "#7a5038"),
    ),
  );

  let seated = 0;
  const benches = rows.map(([size, perBench], row) => {
    const { bench, benches: starts } = across(row);
    const y = tops[row]!;
    const margin = 0.16 * size;
    const apart = (bench - 2 * margin) / perBench;
    const middle = (3 * perBench - 1) / 2;
    const seats = Array.from({ length: 3 * perBench }, (_, i) => i)
      .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle) || a - b)
      .map((i): Seat => ({
        number: ++seated,
        x: tenth(
          starts[Math.floor(i / perBench)]! +
            margin +
            apart * ((i % perBench) + 0.5),
        ),
        y: tenth(y),
        size,
        reach: Math.min(0.6 * size, 0.47 * apart),
      }));
    const thick = plank[row]!;
    const planks = starts.flatMap((x) => [
      rect(x - 0.6, y, bench + 1.2, thick, shade("#a86f47", row)),
      rect(
        x - 0.6,
        y,
        bench + 1.2,
        Math.max(1.2, thick * 0.34),
        shade("#e2ab7f", row),
      ),
    ]);
    return { seats, planks };
  });

  const back = across(last);
  return {
    viewBox: `0 ${tenth(highest - 7)} ${width} ${tenth(height - highest + 7)}`,
    seats: seated,
    frame: shape(
      [
        [0, height],
        ...frontToBack.map((row): [number, number] => [
          across(row).left,
          top(row),
        ]),
        ...backToFront.map((row): [number, number] => [
          across(row).right,
          top(row),
        ]),
        [width, height],
      ],
      "#33211a",
    ),
    risers,
    stairs,
    legs,
    benches,
    rail: rect(
      back.left - 3,
      highest - 6,
      back.right - back.left + 6,
      8,
      shade("#c98f66", 6),
    ),
  };
}

export type Bleachers = ReturnType<typeof layOut>;

/** The most people the slider goes to, so every one of them has to have a seat. */
export const MOST_PEOPLE = 200;

/** The same gym for a laptop, a tablet and a phone. */
export const BLEACHERS = {
  wide: layOut({
    width: 1280,
    stair: 46,
    narrowing: 0.022,
    rows: [
      [36, 9],
      [32, 10],
      [28.5, 11],
      [25.5, 12],
      [24.5, 12],
      [22, 13],
    ],
  }),
  medium: layOut({
    width: 800,
    stair: 30,
    narrowing: 0.016,
    rows: [
      [29, 7],
      [25.5, 8],
      [22, 9],
      [19.5, 10],
      [17.5, 11],
      [17, 11],
      [15.5, 12],
    ],
  }),
  narrow: layOut({
    width: 348,
    stair: 15,
    narrowing: 0.012,
    rows: [
      [27, 3],
      [22, 4],
      [18, 5],
      [15, 6],
      [11.8, 8],
      [10.4, 9],
      [9.3, 10],
      [8.4, 11],
      [7.7, 12],
    ],
  }),
};
