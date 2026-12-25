"use client";

import { NARROW } from "../building/measured";
import { Piped, placeIn } from "../building/piped";
import { stepped, type Pipe, type Point } from "../building/pipes";
import rooms from "../building/room.module.css";

/** A point on something, as shares of its width and height. */
const on = (place: DOMRect, across: number, down: number): Point => [
  place.left + place.width * across,
  place.top + place.height * down,
];

const CORNER = 14;

/** From point to point in straight runs, with the corners rounded. */
function rounded(points: readonly Point[]): string {
  return points
    .map(([x, y], i) => {
      const before = points[i - 1];
      const after = points[i + 1];
      if (!before) return `M${x} ${y}`;
      if (!after) return `L${x} ${y}`;
      const towards = ([toX, toY]: Point) =>
        `${x + Math.sign(toX - x) * CORNER} ${y + Math.sign(toY - y) * CORNER}`;
      return `L${towards(before)}Q${x} ${y} ${towards(after)}`;
    })
    .join("");
}

/** From "Everyone" to the bus, and from "Exec board" around under the list to the car. */
function onTheRoad(scene: HTMLElement): Pipe[] | null {
  if (window.matchMedia(NARROW).matches) return [];
  const list = placeIn(scene, "invited");
  const busAt = placeIn(scene, "bus");
  const carAt = placeIn(scene, "car");
  if (!list || !busAt || !carAt) return null;
  const everyone = on(list, 0, 0.34);
  const bus = on(busAt, 0.802, 0.006);
  const exec = on(list, 0, 0.543);
  const car = on(carAt, 0.476, 0.006);
  const beside = exec[0] - 20;
  const below = list.bottom + 14;
  const under = below + (car[1] - below) * 0.45;
  return [
    {
      path: rounded([everyone, [bus[0], everyone[1]], bus]),
      ends: [everyone, bus],
    },
    {
      path: rounded([
        exec,
        [beside, exec[1]],
        [beside, under],
        [car[0], under],
        car,
      ]),
      ends: [exec, car],
    },
  ];
}

/** From the box you are holding to the same event in the calendar. */
function fromTheCloset(scene: HTMLElement): Pipe[] | null {
  if (window.matchMedia(NARROW).matches) return [];
  const handAt = placeIn(scene, "hand");
  const calendar = placeIn(scene, "last-year");
  if (!handAt || !calendar) return null;
  const hand = on(handAt, 1, 0.5);
  const card = on(calendar, 0, 0.551);
  return [
    { path: stepped(hand, (hand[0] + card[0]) / 2, card), ends: [hand, card] },
  ];
}

type Scene = { className?: string; children: React.ReactNode };

export const RoadPipes = ({ className, children }: Scene) => (
  <Piped measure={onTheRoad} className={`${rooms.inside} ${className ?? ""}`}>
    {children}
  </Piped>
);
export const ClosetPipe = ({ className, children }: Scene) => (
  <Piped
    measure={fromTheCloset}
    className={`${rooms.inside} ${className ?? ""}`}
  >
    {children}
  </Piped>
);
