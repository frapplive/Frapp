import { describe, expect, it } from "vitest";
import {
  DUES_WORDS,
  acceptsDollars,
  dollarsDraft,
  dollarsFact,
  duesAccess,
  duesAmountFields,
  duesLocked,
  parseDollars,
} from "./dues-settings";

describe("dues settings (#7900)", () => {
  it("shows cents as dollars, whole or to the cent", () => {
    expect(dollarsDraft(42500)).toBe("425");
    expect(dollarsDraft(4250)).toBe("42.50");
    expect(dollarsFact(0)).toBe("$0");
    expect(dollarsFact(2555)).toBe("$25.55");
  });

  it("takes dollars while typing and refuses what can't become an amount", () => {
    expect(acceptsDollars("")).toBe(true);
    expect(acceptsDollars("42.5")).toBe(true);
    expect(acceptsDollars("$42")).toBe(true);
    expect(acceptsDollars("42.555")).toBe(false);
    expect(acceptsDollars("-1")).toBe(false);
    expect(acceptsDollars("abc")).toBe(false);
  });

  it("parses an amount to whole cents, never past the API's ceiling", () => {
    expect(parseDollars("425")).toBe(42500);
    expect(parseDollars("$42.50")).toBe(4250);
    expect(parseDollars(".")).toBeNull();
    expect(parseDollars("")).toBeNull();
    expect(parseDollars("1000000")).toBeNull();
  });

  it("reads with chapter-config:view and changes with chapter-config:manage", () => {
    expect(duesAccess(["members:view"])).toEqual({
      reads: false,
      manages: false,
    });
    expect(duesAccess(["chapter-config:view"])).toEqual({
      reads: true,
      manages: false,
    });
    expect(
      duesAccess(["chapter-config:view", "chapter-config:manage"]),
    ).toEqual({ reads: true, manages: true });
    expect(duesAccess(["*"])).toEqual({ reads: true, manages: true });
  });

  it("locks for the beta first, then for the role", () => {
    expect(duesLocked({ manages: true }, false)).toBe(DUES_WORDS.offForBeta);
    expect(duesLocked({ manages: false }, true)).toBe(
      "Your role can't change this",
    );
    expect(duesLocked({ manages: true }, true)).toBe(false);
  });

  it("lists today's amounts in today's order, the pledge term naming its own", () => {
    expect(duesAmountFields("Aspirant").map((field) => field.label)).toEqual([
      "Active member dues",
      "Aspirant dues",
      "Alumni dues",
      "Late fee",
      "Scholarship pool",
    ]);
  });
});
