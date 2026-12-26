import { AA_NORMAL, contrastRatio, mixHex, parseHex } from "@repo/color";
import { describe, expect, it } from "vitest";
import { CARDS, paper, PAPERS, ticket } from "./paper";

const ratio = (a: string, b: string) =>
  contrastRatio(parseHex(a)!, parseHex(b)!);

describe("ink reads on every paper", () => {
  it.each(PAPERS.flatMap((name) => [name, `${name}End`] as const))(
    "on the %s",
    (sheet) => {
      for (const ink of ["ink", "inkMuted", "inkRust", "inkGreen"] as const)
        expect(ratio(paper[ink], paper[sheet]), ink).toBeGreaterThanOrEqual(
          AA_NORMAL,
        );
    },
  );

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

  it("on a small label, over a sheet and over a ticket", () => {
    // Each label is ink, or black, laid thinly over what is under it.
    const alpha = (rgba: string) => Number(/([\d.]+)\)$/.exec(rgba)![1]);
    for (const sheet of [paper.sheet, paper.sheetEnd])
      for (const ink of ["inkMuted", "inkRust", "inkGreen"] as const)
        expect(
          ratio(paper[ink], mixHex(sheet, paper.ink, alpha(paper.label))),
          ink,
        ).toBeGreaterThanOrEqual(AA_NORMAL);
    for (const { near, far } of Object.values(ticket))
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
