import { describe, expect, it } from "vitest";
import { litParts, litRuns, matchWords } from "./lit-words";

describe("the words of a search", () => {
  it("are lower-cased, each once, longest first", () => {
    expect(matchWords("  Dues  due DUES formal ")).toEqual([
      "formal",
      "dues",
      "due",
    ]);
  });

  it("are none for a search of only spaces", () => {
    expect(matchWords("   ")).toEqual([]);
  });
});

describe("lighting the match", () => {
  it("lights every place a searched word appears, whatever its case", () => {
    expect(litRuns("Dues are DUE", matchWords("due"))).toEqual([
      { text: "Due", lit: true },
      { text: "s are ", lit: false },
      { text: "DUE", lit: true },
    ]);
  });

  it("takes the longer word where two start at the same place", () => {
    expect(litRuns("dues", matchWords("du dues"))).toEqual([
      { text: "dues", lit: true },
    ]);
  });

  it("lights the word that comes first, not the longest one", () => {
    expect(litRuns("due formal", matchWords("formal due"))).toEqual([
      { text: "due", lit: true },
      { text: " ", lit: false },
      { text: "formal", lit: true },
    ]);
  });

  it("leaves the words alone with nothing to light", () => {
    expect(litRuns("Dues", [])).toEqual([{ text: "Dues", lit: false }]);
  });

  it("lights the right letters when lowercasing would lengthen one", () => {
    expect(litRuns("İstanbul dues", matchWords("dues"))).toEqual([
      { text: "İstanbul ", lit: false },
      { text: "dues", lit: true },
    ]);
  });

  it("never cuts an emoji: a word inside one lights it whole", () => {
    expect(litParts("nice 👍🏽 🎉", matchWords("👍"))).toEqual([
      { kind: "text", runs: [{ text: "nice ", lit: false }] },
      { kind: "emoji", emoji: "👍🏽", lit: true },
      { kind: "text", runs: [{ text: " ", lit: false }] },
      { kind: "emoji", emoji: "🎉", lit: false },
    ]);
  });
});
