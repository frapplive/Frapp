"use client";

import { NARROW } from "../building/measured";
import { Piped, placeIn } from "../building/piped";
import { stepped, type Pipe, type Point } from "../building/pipes";

/** From the first task on the phone to the slip over whoever did it. Only one of the crews is out at a time. */
function toWhoDidIt(scene: HTMLElement): Pipe[] {
  const task = placeIn(scene, "first-task");
  const slip = [...scene.querySelectorAll('[data-pipe="raked"]')]
    .map((el) => placeIn(scene, el))
    .find((place) => place !== null);
  if (!task || !slip) return [];
  const x = slip.left + slip.width / 2 - 6;
  const from: Point = [task.left, task.top];
  const to: Point = [x, slip.top + 10];
  return [
    {
      path: `M${from[0]} ${from[1]}H${x + 14}Q${x} ${from[1]} ${x} ${from[1] + 14}V${to[1]}`,
      ends: [from, to],
    },
  ];
}

/** From what somebody asked for to the calendar, and from there to you. */
function throughTheCalendar(scene: HTMLElement): Pipe[] {
  const asked = placeIn(scene, "asked");
  const calendar = placeIn(scene, "calendar");
  const yours = placeIn(scene, "yours");
  if (!asked || !calendar || !yours) return [];
  if (window.matchMedia(NARROW).matches) return [];
  const date = calendar.top + calendar.height * 0.42;
  const pipe = (from: Point, to: Point): Pipe => ({
    path: stepped(from, (from[0] + to[0]) / 2, to),
    ends: [from, to],
  });
  return [
    pipe([asked.right, asked.top + asked.height * 0.3], [calendar.left, date]),
    pipe(
      [calendar.right + 6, date],
      [yours.left, yours.top + yours.height * 0.3],
    ),
  ];
}

type Scene = { className?: string; children: React.ReactNode };

export const RakedPipe = (scene: Scene) => (
  <Piped measure={toWhoDidIt} {...scene} />
);
export const CalendarPipes = (scene: Scene) => (
  <Piped measure={throughTheCalendar} {...scene} />
);
