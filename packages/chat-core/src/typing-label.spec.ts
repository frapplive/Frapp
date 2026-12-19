import { describe, expect, test } from "vitest";
import { memberFallbackLabel } from "@repo/validation";
import { typingLine } from "./typing-label";

const names: Record<string, string> = {
  p: "Paul Carlson",
  s: "Shawn Klein",
  a: "Alex Moore",
  w: "Winston Hewitt",
  m: "Moiz Steenhuis",
  p2: "Paul Reyes",
  "blank-1234567": memberFallbackLabel("blank-1234567"),
};
const nameOf = (id: string) => names[id] ?? null;
const spoken = (ids: string[]) => typingLine(ids, nameOf)?.spoken ?? null;

describe("typingLine (#4014, #3785)", () => {
  test("nobody typing is no row", () => {
    expect(typingLine([], nameOf)).toBeNull();
  });

  test("one typist is named in full, as above their messages", () => {
    expect(spoken(["p"])).toBe("Paul Carlson is typing");
  });

  test("two and three typists go by first name", () => {
    expect(spoken(["p", "s"])).toBe("Paul and Shawn are typing");
    expect(spoken(["p", "s", "a"])).toBe("Paul, Shawn and Alex are typing");
  });

  test("four or more name two, then count the rest", () => {
    expect(spoken(["p", "s", "a", "w"])).toBe(
      "Paul, Shawn and 2 others are typing",
    );
    expect(spoken(["p", "s", "a", "w", "m"])).toBe(
      "Paul, Shawn and 3 others are typing",
    );
  });

  test("two who share a first name are both named in full", () => {
    expect(spoken(["p", "p2"])).toBe("Paul Carlson and Paul Reyes are typing");
  });

  test("a member with no name keeps their whole fallback label", () => {
    expect(spoken(["blank-1234567", "s"])).toBe(
      `${memberFallbackLabel("blank-1234567")} and Shawn are typing`,
    );
  });

  test("keeps a nickname whole, as above their messages", () => {
    const withNick = (id: string) => (id === "n" ? "Big Mike" : nameOf(id));
    expect(typingLine(["n", "s"], withNick, (id) => id === "n")?.spoken).toBe(
      "Big Mike and Shawn are typing",
    );
  });

  test("marks each name, so a surface can set it apart", () => {
    expect(typingLine(["p", "s"], nameOf)?.parts).toEqual([
      { text: "Paul", name: true },
      { text: " and ", name: false },
      { text: "Shawn", name: true },
      { text: " are typing", name: false },
    ]);
  });

  test("hands back the named typists, in order, for their faces", () => {
    expect(typingLine(["x", "s", "p"], nameOf)?.typists).toEqual([
      { id: "s", name: "Shawn Klein" },
      { id: "p", name: "Paul Carlson" },
    ]);
  });

  test("a typist the roster can't name yet is left out, never Someone", () => {
    expect(typingLine(["x"], nameOf)).toBeNull();
    expect(spoken(["x", "p"])).toBe("Paul Carlson is typing");
    expect(spoken(["p", "x", "s"])).toBe("Paul and Shawn are typing");
  });

  test("counts only the named toward the others", () => {
    expect(spoken(["p", "s", "a", "x"])).toBe(
      "Paul, Shawn and Alex are typing",
    );
  });
});
