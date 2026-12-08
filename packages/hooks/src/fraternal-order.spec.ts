import { describe, expect, test } from "vitest";
import {
  fraternalOrderComparator,
  fraternalRank,
  usesFraternalOrder,
} from "./fraternal-order";

const CLASSES = [{ id: "alpha" }, { id: "beta" }];

function member(
  display_name: string,
  pledge_class_id: string | null,
  order_number: number | null,
) {
  return { display_name, pledge_class_id, order_number };
}

function sorted(members: ReturnType<typeof member>[]) {
  return [...members]
    .sort(fraternalOrderComparator(CLASSES))
    .map((entry) => entry.display_name);
}

describe("fraternalOrderComparator", () => {
  test("oldest class first, then number, then members with neither", () => {
    expect(
      sorted([
        member("Neither", null, null),
        member("Beta 1", "beta", 1),
        member("Alpha 2", "alpha", 2),
        member("Alpha 1", "alpha", 1),
      ]),
    ).toEqual(["Alpha 1", "Alpha 2", "Beta 1", "Neither"]);
  });

  test("a member with a class and no number follows that class's numbered members", () => {
    expect(
      sorted([
        member("Alpha unnumbered", "alpha", null),
        member("Beta 1", "beta", 1),
        member("Alpha 9", "alpha", 9),
      ]),
    ).toEqual(["Alpha 9", "Alpha unnumbered", "Beta 1"]);
  });

  test("members with no class come after every class, by number, then by name", () => {
    expect(
      sorted([
        member("Zed", null, null),
        member("Abe", null, null),
        member("Roll 40", null, 40),
        member("Roll 7", null, 7),
        member("Beta unnumbered", "beta", null),
      ]),
    ).toEqual(["Beta unnumbered", "Roll 7", "Roll 40", "Abe", "Zed"]);
  });

  test("equal numbers fall back to name, ignoring case", () => {
    expect(
      sorted([
        member("bob", "alpha", 3),
        member("Al", "alpha", 3),
        member("Cy", "alpha", 3),
      ]),
    ).toEqual(["Al", "bob", "Cy"]);
  });

  test("a member with no name sorts by the label their row shows, not as blank", () => {
    const comparator = fraternalOrderComparator(CLASSES);
    const unnamed = {
      display_name: "  ",
      user_id: "zzz99999-0000",
      pledge_class_id: null,
      order_number: null,
    };
    expect(
      [unnamed, member("Aaron", null, null)].sort(comparator)[0],
    ).toMatchObject({ display_name: "Aaron" });
  });

  test("a class the list doesn't hold sorts as no class", () => {
    expect(
      sorted([member("Stale 1", "deleted", 1), member("Beta 5", "beta", 5)]),
    ).toEqual(["Beta 5", "Stale 1"]);
  });

  test("the chapter's order decides, not the class id", () => {
    const comparator = fraternalOrderComparator([
      { id: "beta" },
      { id: "alpha" },
    ]);
    expect(
      [member("A", "alpha", 1), member("B", "beta", 1)]
        .sort(comparator)
        .map((entry) => entry.display_name),
    ).toEqual(["B", "A"]);
  });
});

describe("usesFraternalOrder", () => {
  test("false for a chapter with no classes and no numbers", () => {
    expect(usesFraternalOrder([], [member("A", null, null)])).toBe(false);
    expect(usesFraternalOrder(undefined, undefined)).toBe(false);
  });

  test("true once the chapter has a class, even with nobody in it", () => {
    expect(usesFraternalOrder(CLASSES, [member("A", null, null)])).toBe(true);
  });

  test("true when a member holds a class the list doesn't show yet", () => {
    expect(usesFraternalOrder([], [member("A", "alpha", null)])).toBe(true);
  });

  test("true for a chapter that keeps only a chapter-wide number", () => {
    expect(usesFraternalOrder([], [member("A", null, 12)])).toBe(true);
  });
});

describe("fraternalRank (#6529)", () => {
  function ranked(
    user_id: string,
    pledge_class_id: string | null,
    order_number: number | null,
    is_alumni = false,
  ) {
    return {
      user_id,
      display_name: user_id,
      pledge_class_id,
      order_number,
      is_alumni,
    };
  }

  test("numbers actives 1..N across the whole chapter, oldest class first", () => {
    const ranks = fraternalRank(
      [
        ranked("Beta 1", "beta", 1),
        ranked("Alpha 2", "alpha", 2),
        ranked("Alpha 1", "alpha", 1),
        ranked("Beta 2", "beta", 2),
      ],
      CLASSES,
    );
    expect([...ranks]).toEqual([
      ["Alpha 1", 1],
      ["Alpha 2", 2],
      ["Beta 1", 3],
      ["Beta 2", 4],
    ]);
  });

  test("alumni hold no place, and the places close up behind them", () => {
    const ranks = fraternalRank(
      [
        ranked("Alpha 1", "alpha", 1, true),
        ranked("Alpha 2", "alpha", 2),
        ranked("Beta 1", "beta", 1),
      ],
      CLASSES,
    );
    expect(ranks.has("Alpha 1")).toBe(false);
    expect(ranks.get("Alpha 2")).toBe(1);
    expect(ranks.get("Beta 1")).toBe(2);
  });

  test("no class, or a class the list no longer holds, has no place", () => {
    const ranks = fraternalRank(
      [
        ranked("No class", null, 1),
        ranked("Deleted class", "gamma", 1),
        ranked("Alpha 1", "alpha", 1),
      ],
      CLASSES,
    );
    expect([...ranks]).toEqual([["Alpha 1", 1]]);
  });

  test("a shared number in one class is placed by name; no place is shared", () => {
    const ranks = fraternalRank(
      [
        ranked("Zed", "alpha", 1),
        ranked("Abe", "alpha", 1),
        ranked("Unnumbered", "alpha", null),
      ],
      CLASSES,
    );
    expect([...ranks]).toEqual([
      ["Abe", 1],
      ["Zed", 2],
      ["Unnumbered", 3],
    ]);
  });

  test("a member without a user id is skipped", () => {
    expect(
      fraternalRank(
        [{ display_name: "x", pledge_class_id: "alpha", order_number: 1 }],
        CLASSES,
      ).size,
    ).toBe(0);
  });
});
