import { AA_NORMAL, contrastRatio, parseHex } from "@repo/color";
import { describe, expect, it } from "vitest";
import { CARDS, paper, PAPERS, ticket } from "./paper";

const ratio = (a: string, b: string) =>
  contrastRatio(parseHex(a)!, parseHex(b)!);

describe("ink reads on every paper", () => {
  it.each(PAPERS.flatMap((name) => [name, `${name}End`] as const))(
    "on the %s",
    (sheet) => {
      for (const ink of ["ink", "inkMuted", "stampRust", "stampGreen"] as const)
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
      for (const ink of [
        "inkLight",
        "stampRustLight",
        "stampGreenLight",
      ] as const)
        for (const side of [near, far])
          expect(ratio(paper[ink], side), ink).toBeGreaterThanOrEqual(
            AA_NORMAL,
          );
    },
  );
});
