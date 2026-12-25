import { describe, expect, it } from "vitest";
import {
  findTimeResult,
  readFindTimeAnswers,
  readFindTimeEnding,
  tallyFindTimeAnswers,
} from "./find-time-result";

const NOW = Date.parse("2026-12-28T21:00:00Z");
const options = [
  { id: "a", starts_at: "2026-12-29T00:00:00Z" },
  { id: "b", starts_at: "2026-12-30T00:00:00Z" },
  { id: "c", starts_at: "2026-12-31T00:00:00Z" },
];
const ids = options.map((option) => option.id);

/** The verdict and the best times for each person's answers. */
function result(...given: Record<string, string>[]) {
  const { byOption } = tallyFindTimeAnswers(
    ids,
    given.map((answers, i) => ({ user_id: `u${i}`, payload: { answers } })),
  );
  const { verdict, best } = findTimeResult(options, byOption, NOW);
  return [verdict, best.map((option) => option.id).join()];
}

describe("findTimeResult (#9181)", () => {
  it("takes the most yeses, then the most if needed", () => {
    expect(result({ a: "yes", b: "yes" }, { b: "yes" })).toEqual(["won", "b"]);
    expect(result({ a: "yes", b: "yes" }, { b: "maybe" })).toEqual([
      "won",
      "b",
    ]);
    // One yes beats any number of if needed.
    expect(result({ a: "yes", b: "maybe" }, { b: "maybe" })).toEqual([
      "won",
      "a",
    ]);
  });

  it("ties when both counts match, and the earliest doesn't win", () => {
    expect(result({ a: "yes", c: "yes" })).toEqual(["tied", "a,c"]);
  });

  it("says when nobody said yes, keeping the times that would do", () => {
    expect(result({ a: "no", b: "maybe" })).toEqual(["no_yes", "b"]);
    expect(result()).toEqual(["no_yes", ""]);
  });

  it("says when the time that won has started", () => {
    const { byOption } = tallyFindTimeAnswers(ids, [
      { user_id: "u", payload: { answers: { a: "yes" } } },
    ]);
    expect(
      findTimeResult(options, byOption, Date.parse(options[0]!.starts_at))
        .verdict,
    ).toBe("passed");
  });
});

describe("tallyFindTimeAnswers", () => {
  it("lists people in the order they answered, and not one with no answer left", () => {
    expect(
      tallyFindTimeAnswers(ids, [
        {
          user_id: "late",
          payload: { answers: { a: "yes" } },
          created_at: "2026-12-02",
        },
        {
          user_id: "early",
          payload: { answers: { a: "yes", b: "no" } },
          created_at: "2026-12-01",
        },
        {
          user_id: "cleared",
          payload: { answers: {} },
          created_at: "2026-12-01",
        },
      ]),
    ).toEqual({
      byOption: {
        a: { yes: ["early", "late"], maybe: [], no: [] },
        b: { yes: [], maybe: [], no: ["early"] },
        c: { yes: [], maybe: [], no: [] },
      },
      answered: ["early", "late"],
    });
  });

  it("drops times the card doesn't list and answers it doesn't know", () => {
    expect(
      readFindTimeAnswers(
        { answers: { a: "yes", b: "perhaps", gone: "no" } },
        ids,
      ),
    ).toEqual({ a: "yes" });
    expect(readFindTimeAnswers({ answers: ["yes"] }, ids)).toEqual({});
    expect(readFindTimeAnswers(null, ids)).toEqual({});
  });
});

describe("readFindTimeEnding", () => {
  it("reads the two it knows, and nothing else", () => {
    expect(["make", "ask", "vote", null].map(readFindTimeEnding)).toEqual([
      "make",
      "ask",
      null,
      null,
    ]);
  });
});
