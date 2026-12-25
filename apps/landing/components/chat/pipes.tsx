"use client";

import { NARROW } from "../building/measured";
import { Piped, placeIn } from "../building/piped";
import { stepped, type Pipe, type Point } from "../building/pipes";

const isNarrow = () => window.matchMedia(NARROW).matches;
const pipe = (path: string, ...ends: Point[]): Pipe => ({ path, ends });

/** Each note that matters: how far down the summary its line is, and how far across the note its pipe starts on a phone. */
const LINES = [
  { down: 0.294, across: 0.06 },
  { down: 0.508, across: 0.94 },
  { down: 0.723, across: 0.5 },
];

/** Where a note lies on the floor, not where it is while it flies in. */
function landed(scene: HTMLElement, name: string): DOMRect | null {
  const note = scene.querySelector<HTMLElement>(`[data-pipe="${name}"]`);
  const floor = note?.offsetParent && placeIn(scene, note.offsetParent);
  if (!note || !floor) return null;
  return new DOMRect(
    floor.left + note.offsetLeft,
    floor.top + note.offsetTop,
    note.offsetWidth,
    note.offsetHeight,
  );
}

/** From each note that matters to its line in the summary. */
function toTheSummary(scene: HTMLElement): Pipe[] {
  const card = placeIn(scene, "summary");
  if (!card) return [];
  return LINES.flatMap(({ down, across }, i) => {
    const note = landed(scene, `note-${i}`);
    if (!note) return [];
    if (isNarrow()) {
      const x = note.left + note.width * across;
      const from: Point = [x, note.bottom - 5];
      const to: Point = [x, card.top + 1];
      return [pipe(`M${x} ${from[1]}V${to[1]}`, from, to)];
    }
    const line = card.top + card.height * down;
    const middle = note.top + note.height / 2;
    const from: Point = [
      note.right - 6,
      Math.abs(line - middle) < 10 ? line : middle,
    ];
    const to: Point = [card.left, line];
    return [pipe(stepped(from, card.left - 30, to, 12), from, to)];
  });
}

/** From the roles that can see exec's channel, on the screen, to the attic. The shares are of the picture and of the drawing. */
function toTheAttic(scene: HTMLElement): Pipe[] {
  const screen = placeIn(scene, "exec");
  const house = placeIn(scene, "house");
  if (!screen || !house) return [];
  const from: Point = [
    screen.left + screen.width * 0.874,
    screen.top + screen.height * 0.244,
  ];
  const to: Point = [
    house.left + house.width * 0.184,
    house.top + house.height * 0.369,
  ];
  return [pipe(stepped(from, (screen.right + house.left) / 2, to), from, to)];
}

/** From your mailbox to what's in it. On a phone the one stands in front of the other. */
function toYourPhone(scene: HTMLElement): Pipe[] {
  const box = placeIn(scene, "your-box");
  const messages = placeIn(scene, "dm");
  if (!box || !messages || isNarrow()) return [];
  const y = box.top + box.height * 0.36;
  const from: Point = [box.right - 4, y];
  const to: Point = [messages.left, y];
  return [pipe(`M${from[0]} ${y}H${to[0]}`, from, to)];
}

type Scene = { className?: string; children: React.ReactNode };

export const SummaryPipes = (scene: Scene) => (
  <Piped measure={toTheSummary} {...scene} />
);
export const AtticPipe = (scene: Scene) => (
  <Piped measure={toTheAttic} {...scene} />
);
export const MailboxPipe = (scene: Scene) => (
  <Piped measure={toYourPhone} {...scene} />
);
