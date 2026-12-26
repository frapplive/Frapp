import type { TentName } from "../councils/chapters";
import { dice } from "../building/dice";
import { SUGGESTIONS } from "../building/suggestions";

/*
 * Who sits where at the night game, and who holds up a sign. The rows go from
 * the back to the front, each one bent up at its sides, with a stair between
 * one chapter and the next.
 */

/** Everybody who came, in the order they're seated. They are made up. */
const FANS =
  "JO KE EC HN MJ CR KP RG EL IW TA FR AW SN GT OP WD NP LR PW RT BD DT LC SB HV MT BN YL LS AE HS PD YA AF GD SM NB TR EG ML TH RC CB".split(
    " ",
  );
/** How much of a row one person gets, at the size they're drawn. */
const ROOM = 125;
/** How near the end of a row somebody with a sign can be. */
const FROM_END = 42;
/** The ways people hold a sign, in degrees. */
const TILTS = [4, -2, 5, 2, -5];

/** The signs for one suggestion are this much further along than the ones for the suggestion over it. */
const FURTHER = 0.12;

/** What a sign is up for: a suggestion, by its place on the board, or whatever goes up first by itself. */
type Cheer = number | "first";

export type Plan = {
  width: number;
  /** The chapters in the stands, from the left. */
  chapters: readonly TentName[];
  /** How big the people in each row are, and how much higher it is at its sides. */
  rows: readonly (readonly [size: number, bend: number])[];
  /** How far down the back row is in the middle, and from there to each next one. */
  top: number;
  rise: number;
  /** How tall the wall under the front row is, and the field before it. */
  wall: number;
  field: number;
  /** How far apart the lines on the field are. */
  yards: number;
  /** How many signs go up by themselves, and for each suggestion. */
  signs: { first: number; each: number };
  seed: number;
};

type Sign = {
  cheer: Cheer;
  /** When it goes up among the others for the same thing, from 0. */
  turn: number;
  tilt: number;
};
export type SeatedFan = {
  who: string;
  chapter: TentName;
  x: number;
  y: number;
  sign?: Sign;
};
type Seat = { row: number; x: number; up: number; sign?: Sign };

/** How far down the edge of a row is, `x` along it. */
export const edgeAt = (
  { width, rows, top, rise }: Plan,
  row: number,
  x: number,
) => top + row * rise - rows[row]![1] * ((2 * x) / width - 1) ** 2;

/** Where the stairs are along the rows. */
export const stairsOf = ({ width, chapters }: Plan) =>
  chapters.slice(1).map((_, i) => ((i + 1) * width) / chapters.length);

/** Everybody in the stands, row by row. */
export function seatEverybody(plan: Plan): SeatedFan[][] {
  const { width, chapters, rows, signs, seed } = plan;
  const { between } = dice(seed);
  const [size] = rows.at(-1)!;
  const apart = ROOM * size;

  const seats = rows.flatMap((_, row) => {
    const first = ((width / 2) % apart) - apart * (row % 2 ? 0.5 : 1);
    const places = Math.ceil((width - first) / apart + 0.6);
    return Array.from({ length: places }, (_, i) => first + i * apart)
      .filter((x) =>
        stairsOf(plan).every((stair) => Math.abs(x - stair) > 0.55 * apart),
      )
      .map((x): Seat => ({
        row,
        x: x + between(-3, 3),
        up: between(-5, 9),
      }));
  });

  // A sign goes to somebody near where one is wanted, clear of the ones already given.
  const given: Seat[] = [];
  const isClear = ({ row, x }: Seat) =>
    x > FROM_END * size &&
    x < width - FROM_END * size &&
    given.every((other) => {
      const rowsAway = Math.abs(other.row - row);
      const clear = rowsAway === 0 ? 0.5 : rowsAway === 1 ? 0.95 : 0;
      return Math.abs(other.x - x) >= clear * apart;
    });
  const giveSign = (cheer: Cheer, turn: number, wanted: number) => {
    const [nearest] = seats
      .filter(isClear)
      .map((seat) => ({
        seat,
        away: Math.abs(seat.x - wanted * width) + between(0, 1.5 * apart),
      }))
      .sort((a, b) => a.away - b.away);
    if (!nearest) return;
    const { seat } = nearest;
    const tilt = TILTS[seats.indexOf(seat) % TILTS.length]!;
    seat.sign = { cheer, turn, tilt };
    seat.x += apart * (given.length % 2 ? 0.13 : -0.13);
    given.push(seat);
  };
  for (let turn = 0; turn < signs.first; turn++)
    giveSign("first", turn, (turn + 0.5) / signs.first);
  // One for every suggestion before any gets another, for the stands with no room for them all.
  for (let turn = 0; turn < signs.each; turn++)
    for (let i = 0; i < SUGGESTIONS.length; i++)
      giveSign(i, turn, (turn + 0.32 + i * FURTHER) / signs.each);

  const last = chapters.length - 1;
  const fans = seats.map(({ row, x, up, sign }, i) => {
    const block = Math.floor((x / width) * chapters.length);
    return {
      row,
      who: FANS[i]!,
      chapter: chapters[Math.min(Math.max(block, 0), last)]!,
      x: Math.round(x),
      y: Math.round(edgeAt(plan, row, x) - up * rows[row]![0]),
      sign,
    };
  });
  return rows.map((_, row) => fans.filter((fan) => fan.row === row));
}
