import { TICKET_COLOURS } from "../look/colours";
import type { kindMarkLook } from "./kind-mark.look";
import type { KindMarkProps } from "./kind-mark.model";

type Part = keyof typeof kindMarkLook.parts;

/** Every color a kind can have, and none. */
export const kindMarkStates: Record<string, KindMarkProps> = Object.fromEntries(
  TICKET_COLOURS.map((color) => [color, { color }]),
);

export const KIND_TICKET_DRAWS: Part[] = [
  "ticket",
  "stub",
  "rest",
  "line",
  "line",
];
