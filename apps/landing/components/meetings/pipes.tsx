"use client";

import { NARROW } from "../building/measured";
import { Piped, placeIn } from "../building/piped";
import { stepped, type Pipe, type Point } from "../building/pipes";
import { ADDED_IT, AGENDA_NARROW } from "./agenda";

/** Where several parts of the scene are. `null` when any of them isn't showing. */
function places<Name extends string>(
  scene: HTMLElement,
  names: readonly Name[],
): Record<Name, DOMRect> | null {
  const found = names.map((name) => [name, placeIn(scene, name)] as const);
  return found.every(([, place]) => place)
    ? (Object.fromEntries(found) as Record<Name, DOMRect>)
    : null;
}

/** The sound goes up from the recorder, between you and whoever is beside you, to the screen it gets written up on. */
function hallPipe(hall: HTMLElement): Pipe[] | null {
  const at = places(hall, ["recorder", "you", "minutes"]);
  if (!at) return null;
  const { recorder, minutes } = at;
  const x = at.you.left;
  // The recorder's end is round, and the pipe may come out of the curve.
  const round = recorder.height / 2;
  const past = Math.max(0, x - (recorder.right - round));
  const y =
    recorder.top + round - Math.sqrt(Math.max(0, round ** 2 - past ** 2));
  return [
    {
      path: `M${x} ${y}V${minutes.bottom}`,
      ends: [
        [x, y],
        [x, minutes.bottom],
      ],
    },
  ];
}

/** Where each end is on the two boards' pictures, as shares of their width and height. */
const ON_THE_BOARDS = {
  wide: { items: 0.0252, rows: [0.4916, 0.6307, 0.7698], couch: 0.973 },
  narrow: { items: 0.035, rows: [0.32, 0.51, 0.705], couch: 0.964 },
};

/** Everybody to what they added, and last meeting's agenda to what got tabled at it. */
function agendaPipes(room: HTMLElement): Pipe[] | null {
  const at = places(room, ["agenda", "couch", "sheet", "tabled"]);
  if (!at) return null;
  const { agenda, couch, sheet, tabled } = at;
  if (window.matchMedia(NARROW).matches) {
    const from: Point = [sheet.left + 6, tabled.top + 13];
    const x = sheet.left - 34;
    const to: Point = [x, couch.bottom - couch.height * 0.12];
    return [
      {
        path: `M${from[0]} ${from[1]}H${x + 12}Q${x} ${from[1]} ${x} ${from[1] - 12}V${to[1]}`,
        ends: [from, to],
      },
    ];
  }
  const people = places(room, ADDED_IT);
  if (!people) return null;
  const on =
    ON_THE_BOARDS[window.matchMedia(AGENDA_NARROW).matches ? "narrow" : "wide"];
  const added = ADDED_IT.map((who, i): Pipe => {
    const person = people[who];
    const from: Point = [person.left + person.width / 2, person.top];
    const to: Point = [
      agenda.left + agenda.width * on.items,
      agenda.top + agenda.height * on.rows[i]!,
    ];
    return {
      path: `M${from[0]} ${from[1]}V${to[1] + 16}Q${from[0]} ${to[1]} ${from[0] + 16} ${to[1]}H${to[0]}`,
      ends: [from, to],
    };
  });
  const across = Math.max(
    couch.top + couch.height * 0.42,
    Math.min(couch.bottom - couch.height * 0.2, tabled.top + 14),
  );
  const from: Point = [sheet.left + 7, across];
  const to: Point = [couch.left + couch.width * on.couch, across];
  return [
    ...added,
    { path: `M${from[0]} ${across}H${to[0]}`, ends: [from, to] },
  ];
}

/** From Sam's task on the phone to the note Sam leaves with. */
function takenPipe(door: HTMLElement): Pipe[] | null {
  const at = places(door, ["phone", "note"]);
  if (!at) return null;
  const { phone, note } = at;
  const y = phone.top + phone.height * 0.395;
  if (window.matchMedia(NARROW).matches) {
    const x = phone.left + phone.width * 0.045;
    const down = Math.max(3, phone.left - 20);
    return [
      {
        path: `M${x} ${y}H${down + 10}Q${down} ${y} ${down} ${y + 10}V${note.top}`,
        ends: [[x, y]],
      },
    ];
  }
  const from: Point = [phone.left + phone.width * 0.955, y];
  return [
    {
      path: stepped(from, (phone.right + note.left) / 2 + 4, [
        note.left,
        note.top + 34,
      ]),
      ends: [from],
    },
  ];
}

type Scene = { className?: string; children: React.ReactNode };

export const HallPipe = (scene: Scene) => (
  <Piped measure={hallPipe} {...scene} />
);
export const AgendaPipes = (scene: Scene) => (
  <Piped measure={agendaPipes} {...scene} />
);
export const TakenPipe = (scene: Scene) => (
  <Piped measure={takenPipe} {...scene} />
);
