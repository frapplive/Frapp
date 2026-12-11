import { describe, expect, it } from "vitest";
import { houseWords } from "./house-words";

describe("houseWords", () => {
  it("reads the house's own counts", () => {
    expect(houseWords(30, 47).home).toBe(
      "The chapter's house: 30 of 47 are home",
    );
  });

  it("says an empty house is empty rather than 0 of 0", () => {
    expect(houseWords(0, 0).home).toBe("The chapter's house, empty so far");
  });
});
