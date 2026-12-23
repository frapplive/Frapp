import { expect, it } from "vitest";
import { JOIN_MARK_MS, joinThenOf } from "./join-mark";

it("knows only join and ask (#8792)", () => {
  expect(["join", "ask"].map(joinThenOf)).toEqual(["join", "ask"]);
  for (const other of [null, undefined, "", "JOIN", "leave", 1]) {
    expect(joinThenOf(other)).toBeNull();
  }
});

it("keeps a mark for a sign-in round trip", () => {
  expect(JOIN_MARK_MS).toBe(30 * 60 * 1000);
});
