import { AA_NORMAL, contrastRatio, mixHex, parseHex } from "@repo/color";
import { describe, expect, it } from "vitest";
import { CARDS, paper, person, PERSON_COLOURS, ticket } from "./paper";
import { faceTint } from "./tokens";

const ratio = (a: string, b: string) =>
  contrastRatio(parseHex(a)!, parseHex(b)!);

describe("ink reads on every paper", () => {
  it.each(CARDS.flatMap((name) => [name, `${name}End`] as const))(
    "in light words on the %s card",
    (card) => {
      expect(ratio(paper.inkLight, paper[card])).toBeGreaterThanOrEqual(
        AA_NORMAL,
      );
    },
  );

  it.each(Object.entries(ticket))(
    "on a %s ticket",
    (_, { stub, near, far }) => {
      expect(ratio(paper.ink, stub)).toBeGreaterThanOrEqual(AA_NORMAL);
      for (const ink of ["inkLight", "inkRustLight", "inkGreenLight"] as const)
        for (const side of [near, far])
          expect(ratio(paper[ink], side), ink).toBeGreaterThanOrEqual(
            AA_NORMAL,
          );
    },
  );

  it("on the bounty board: dark words on a notice, light ones on its seal", () => {
    for (const ink of ["ink", "inkMuted", "inkRust"] as const)
      expect(ratio(paper[ink], paper.parchment), ink).toBeGreaterThanOrEqual(
        AA_NORMAL,
      );
    expect(ratio(paper.inkLight, paper.seal)).toBeGreaterThanOrEqual(AA_NORMAL);
  });

  it.each(Object.entries(person))("on a %s name card", (_, { near, far }) => {
    for (const side of [near, far])
      expect(ratio(paper.inkLight, side)).toBeGreaterThanOrEqual(AA_NORMAL);
  });

  it("on the wall calendar: its days, those outside the month, and today", () => {
    for (const side of [ticket.coral.near, ticket.coral.far])
      for (const ink of ["inkLight", "inkLightMuted", "inkLate"] as const)
        expect(ratio(paper[ink], side), ink).toBeGreaterThanOrEqual(AA_NORMAL);
  });

  it("on a small label, over a ticket and over a name card", () => {
    // A label is black, laid thinly over what is under it.
    const alpha = (rgba: string) => Number(/([\d.]+)\)$/.exec(rgba)![1]);
    for (const { near, far } of [
      ...Object.values(ticket),
      ...Object.values(person),
    ])
      for (const side of [near, far])
        for (const ink of [
          "inkLight",
          "inkRustLight",
          "inkGreenLight",
        ] as const)
          expect(
            ratio(paper[ink], mixHex(side, "#000000", alpha(paper.labelNight))),
            ink,
          ).toBeGreaterThanOrEqual(AA_NORMAL);
  });
});

it("has a color for a person for each tint behind their letters, in its order", () => {
  expect(PERSON_COLOURS).toHaveLength(faceTint.length);
  expect(Object.keys(person)).toEqual([...PERSON_COLOURS]);
});
