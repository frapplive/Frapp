"use client";

import { NARROW } from "../building/measured";
import { placeIn } from "../building/piped";
import { rounded, stepped, type Pipe, type Point } from "../building/pipes";

export const isNarrow = () =>
  typeof window.matchMedia === "function" && window.matchMedia(NARROW).matches;

/**
 * From the question that's asked, out under the switchboard, to its bubble on
 * your phone, or to the top of the phone where that stands under the board.
 * `bubble` is how far down the phone it is, as a share.
 */
export function toThePhone(
  scene: HTMLElement,
  question: string,
  bubble: number,
): Pipe[] | null {
  const card = [
    ...scene.querySelectorAll(`button[data-pipe="${question}"]`),
  ].flatMap((button) => placeIn(scene, button) ?? [])[0];
  const phone = placeIn(scene, "phone");
  if (!card || !phone) return null;
  const from: Point = [card.left + card.width / 2, card.bottom - 2];
  if (isNarrow()) {
    const middle = phone.left + phone.width / 2;
    const straight = Math.abs(middle - from[0]) < 30;
    const between = phone.top - 34;
    const path = straight
      ? [[middle, from[1]] as const]
      : [from, [from[0], between] as const, [middle, between] as const];
    return [
      {
        path: rounded([...path, [middle, phone.top - 6]]),
        ends: [[middle, phone.top - 9]],
      },
    ];
  }
  const under = card.bottom + 24;
  const beside = phone.left - 34;
  const to: Point = [phone.left - 14, phone.top + phone.height * bubble];
  return [
    {
      path: rounded([
        from,
        [from[0], under],
        [beside, under],
        [beside, to[1]],
        to,
      ]),
      ends: [to],
    },
  ];
}

/** From your answer to the folder it came out of. */
export function toTheBudget(scene: HTMLElement): Pipe[] | null {
  const answer = placeIn(scene, "answer");
  const folder = placeIn(scene, "budget");
  if (!answer || !folder) return null;
  const to: Point = [folder.left + 4, folder.top + folder.height * 0.55];
  if (isNarrow()) {
    const from: Point = [answer.left + 2, answer.top + answer.height * 0.3];
    // Out in the margin, but never off the screen.
    const margin = 8 - scene.getBoundingClientRect().left;
    const beside = Math.max(answer.left - 12, margin);
    return [{ path: stepped(from, beside, to), ends: [from, to] }];
  }
  const from: Point = [answer.right, answer.top + answer.height * 0.52];
  const beside = Math.min(answer.right + 26, (answer.right + folder.left) / 2);
  return [{ path: stepped(from, beside, to), ends: [from, to] }];
}
