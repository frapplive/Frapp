"use client";

import { useCallback } from "react";
import { NARROW } from "../building/measured";
import { Piped, placeIn } from "../building/piped";
import { rounded, stepped, type Pipe, type Point } from "../building/pipes";

const isNarrow = () => window.matchMedia(NARROW).matches;
const pipe = (path: string, ...ends: [Point, Point]): Pipe => ({ path, ends });
/** Across, and then up or down. */
const elbow = (from: Point, to: Point) =>
  pipe(rounded([from, [to[0], from[1]], to]), from, to);

type Scene = { className?: string; children: React.ReactNode };

/** How many points across the phone is, and how far its frame goes past its screen. */
const PHONE = { points: 402, frame: 14 };

/** From the budget on the phone to the budget in your hand. The filing cabinets are drawn at each size, and only one of them shows. */
export function BudgetPipe({
  row,
  ...scene
}: Scene & {
  /** How far down the screen the budget is, in the phone's own points. */
  row: number;
}) {
  const measure = useCallback(
    (room: HTMLElement): Pipe[] => {
      const screen = placeIn(room, "documents");
      const folder = [...room.querySelectorAll('[data-pipe="budget"]')]
        .map((el) => placeIn(room, el))
        .find((place) => place !== null);
      if (!screen || !folder || isNarrow()) return [];
      const from: Point = [
        screen.left - PHONE.frame,
        screen.top + row * (screen.width / PHONE.points),
      ];
      const to: Point = [folder.left + folder.width / 2, folder.top + 8];
      return [elbow(from, to)];
    },
    [row],
  );
  return <Piped measure={measure} {...scene} />;
}

/** From the drawer that's open to the card that says who can open it. */
const toTheCard =
  (drawer: number) =>
  (cabinet: HTMLElement): Pipe[] => {
    const open = placeIn(cabinet, `drawer-${drawer}`);
    const card = placeIn(cabinet, "access");
    if (!open || !card || isNarrow()) return [];
    // An open drawer is a little lower and wider than its place in the cabinet.
    const from: Point = [open.right + 14, open.top + open.height / 2 + 34];
    const to: Point = [card.left, card.top + card.height / 2];
    return [pipe(stepped(from, (from[0] + to[0]) / 2, to), from, to)];
  };
const FROM_EACH_DRAWER = [0, 1, 2].map(toTheCard);

export const AccessPipe = ({ open, ...scene }: Scene & { open: number }) => (
  <Piped measure={FROM_EACH_DRAWER[open]!} {...scene} />
);

/** From the link in the old message to the newest bylaws. */
function toTheNewest(board: HTMLElement): Pipe[] {
  const link = placeIn(board, "link");
  const message = placeIn(board, "message");
  const paper = placeIn(board, "bylaws");
  const old = placeIn(board, "old-bylaws");
  if (!link || !message || !paper || !old) return [];
  const middle = paper.left + paper.width / 2;
  if (isNarrow()) {
    const from: Point = [link.right - 24, link.bottom + 2];
    const to: Point = [middle, paper.top + 2];
    const across = (paper.top + message.bottom) / 2 - 6;
    return [
      pipe(rounded([from, [from[0], across], [to[0], across], to]), from, to),
    ];
  }
  const from: Point = [link.right, link.top + link.height * 0.36];
  const to: Point = [middle - 14, paper.top + 8];
  const up = Math.min((link.right + middle) / 2, old.left - 20);
  return [pipe(stepped(from, up, to), from, to)];
}
export const LinkPipe = (scene: Scene) => (
  <Piped measure={toTheNewest} {...scene} />
);

/** From the end of what's marked in the contract to the answer. It can run over a few lines. */
function toTheAnswer(desk: HTMLElement): Pipe[] {
  const marked = desk.querySelector("mark");
  const page = placeIn(desk, "page");
  const answer = placeIn(desk, "answer");
  if (!marked || !page || !answer) return [];
  const { left, top } = desk.getBoundingClientRect();
  const lines = [...marked.getClientRects()];
  const after = (line: DOMRect): Point => [
    line.right - left + 5,
    line.top - top + line.height / 2,
  ];
  if (isNarrow()) {
    const from = after(lines.at(-1)!);
    const to: Point = [page.right - 15, answer.top];
    return [elbow(from, to)];
  }
  const from = after(lines.reduce((a, b) => (b.right > a.right ? b : a)));
  const to: Point = [answer.left, answer.top + answer.height * 0.52];
  return [pipe(stepped(from, (from[0] + to[0]) / 2, to), from, to)];
}
export const AnswerPipe = (scene: Scene) => (
  <Piped measure={toTheAnswer} {...scene} />
);
