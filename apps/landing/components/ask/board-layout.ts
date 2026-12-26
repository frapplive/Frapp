import type { Point } from "../building/pipes";
import { QUESTIONS, SOCKETS, type Question, type Socket } from "./questions";

type Size = {
  width: number;
  height: number;
  /** Where the cabinet's left side is. */
  left: number;
  /** From one socket to the next. */
  across: number;
  down: number;
  /** The name over each socket, on a plate that gives every letter this much room, and Members a little more. */
  names: { size: number; letter: number; margin: number; members: number };
  /** How deep the shelf is that the questions lie on, and what's under it. */
  shelf: number;
  foot: number;
  questions: { size: number; columns: number; gap: Point };
  cord: number;
  /** Where you stand, when there's room for you. */
  you?: number;
};

/** On a laptop, on a small one, and on a phone. */
export type BoardSize = "wide" | "middle" | "narrow";

export const BOARDS: Readonly<Record<BoardSize, Size>> = {
  wide: {
    width: 800,
    height: 346,
    left: 16,
    across: 142,
    down: 74,
    names: { size: 14, letter: 7.84, margin: 14, members: 0 },
    shelf: 74,
    foot: 62,
    questions: { size: 15, columns: 4, gap: [12, 0] },
    cord: 6.5,
    you: 718,
  },
  middle: {
    width: 664,
    height: 356,
    left: 6,
    across: 115,
    down: 72,
    names: { size: 14.5, letter: 8.12, margin: 14, members: 0 },
    shelf: 92,
    foot: 56,
    questions: { size: 16, columns: 2, gap: [24, 10] },
    cord: 6,
    you: 590,
  },
  narrow: {
    width: 412,
    height: 384,
    left: 6,
    across: 89,
    down: 74,
    names: { size: 14.5, letter: 7.25, margin: 8, members: 6 },
    shelf: 124,
    foot: 58,
    questions: { size: 16, columns: 2, gap: [24, 6] },
    cord: 5,
  },
};

const FLOOR = 14;
/** How far up the card that's asked stands. */
export const RAISED = 3;
/** How far down the cabinet its panel starts, and the first name on it. */
export const PANEL = 26;
const FIRST_NAME = PANEL + 17;

/** Where everything is on the cabinet, from its top left corner. */
function layOut(size: Size) {
  const { across, down, names, shelf, foot, questions } = size;
  const { columns, gap } = questions;
  const width = 4 * across + 44;
  const shelfTop = PANEL + 2 * down + 18;
  const height = shelfTop + shelf + foot;
  const plate = names.size * 1.62;
  const sockets = SOCKETS.flatMap((row, r) =>
    row.map((name, i) => {
      const letters = name.length * names.letter + names.margin;
      const top = FIRST_NAME + r * down;
      return {
        name,
        x: 22 + across * (i + 0.5),
        top,
        bottom: top + plate,
        hole: top + plate + 25,
        width: Math.max(54, letters + (name === "Members" ? names.members : 0)),
      };
    }),
  );
  const cards = {
    left: 10,
    top: shelfTop + 10,
    width: width - 20,
    height: shelf - 20,
  };
  const rows = QUESTIONS.length / columns;
  const card = {
    width: (cards.width - gap[0] * (columns - 1)) / columns,
    height: (cards.height - gap[1] * (rows - 1)) / rows,
  };
  return {
    width,
    height,
    /** On the whole board, which stands a little over the floor. */
    top: size.height - FLOOR - height,
    shelfTop,
    sockets,
    cards,
    card,
  };
}

export const LAYOUTS = {
  wide: layOut(BOARDS.wide),
  middle: layOut(BOARDS.middle),
  narrow: layOut(BOARDS.narrow),
};

type Cord = { path: string; width: number; end: Point };

/** A question's cords, from its card to each socket the answer is in. */
export function cordsFor(size: BoardSize, asked: Question): Cord[] {
  const { cards, card, sockets } = LAYOUTS[size];
  const { cord, questions } = BOARDS[size];
  const { columns, gap } = questions;
  const socket = (name: Socket) => sockets.find((s) => s.name === name)!;
  const tasks = socket("Tasks");
  const points = socket("Points");
  const index = QUESTIONS.indexOf(asked);
  const column = index % columns;
  const left = cards.left + column * (card.width + gap[0]);
  const underAnother = index >= columns;

  return asked.from.map((name, i) => {
    const { x, hole } = socket(name);
    // Two cords from one card run side by side.
    const side = asked.from.length > 1 ? (i === 0 ? -1 : 1) : 0;
    let path: string;
    let from: Point;
    if (underAnother) {
      // Out of the card's side, and up between the two over it.
      const edge = column === 0 ? left + card.width - 2 : left + 2;
      const y = cards.top + card.height * 1.5 + gap[1] - RAISED + side * 5;
      from = [cards.left + cards.width / 2 + side * 3.2, cards.top - 2];
      path = `M${edge} ${y}Q${from[0]} ${y} ${from[0]} ${y - 12}V${from[1]}`;
    } else {
      from = [left + card.width * (0.5 + side * 0.17), cards.top];
      path = `M${from[0]} ${from[1]}`;
    }
    if (hole < tasks.hole) {
      // The top row is reached between two names, never over them.
      const between =
        (tasks.x + tasks.width / 2 + points.x - points.width / 2) / 2;
      const up = between + side * 5;
      const below = tasks.hole + 12;
      const above = tasks.top - 3;
      path += `C${from[0]} ${from[1] - 16} ${up} ${below + 20} ${up} ${below}V${above}C${up} ${above - 16} ${x} ${hole + 30} ${x} ${hole}`;
    } else {
      path += `C${from[0]} ${from[1] - 22} ${x} ${hole + 46} ${x} ${hole}`;
    }
    return { path, width: underAnother ? 5 : cord, end: [x, hole] };
  });
}
