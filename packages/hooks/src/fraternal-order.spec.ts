import { describe, expect, test } from "vitest";
import {
  fraternalDrop,
  fraternalOrderComparator,
  fraternalRank,
  orderViewDrop,
  usesFraternalOrder,
  type OrderViewLine,
} from "./fraternal-order";

const CLASSES = [{ id: "alpha" }, { id: "beta" }];

/** A member with a stored place (`fraternal_position`) or none. */
function member(
  display_name: string,
  pledge_class_id: string | null,
  fraternal_position: number | null,
) {
  return { display_name, pledge_class_id, fraternal_position };
}

function sorted(members: ReturnType<typeof member>[]) {
  return [...members]
    .sort(fraternalOrderComparator(CLASSES))
    .map((entry) => entry.display_name);
}

describe("fraternalOrderComparator", () => {
  test("oldest class first, then the stored place, then members with no class", () => {
    expect(
      sorted([
        member("Neither", null, null),
        member("Beta 1", "beta", 1),
        member("Alpha 2", "alpha", 2),
        member("Alpha 1", "alpha", 1),
      ]),
    ).toEqual(["Alpha 1", "Alpha 2", "Beta 1", "Neither"]);
  });

  test("a member nobody placed follows the placed members of their class", () => {
    expect(
      sorted([
        member("Alpha unnumbered", "alpha", null),
        member("Beta 1", "beta", 1),
        member("Alpha 9", "alpha", 9),
      ]),
    ).toEqual(["Alpha 9", "Alpha unnumbered", "Beta 1"]);
  });

  test("members with no class come after every class, A to Z by last name, any place ignored", () => {
    expect(
      sorted([
        member("Ann Zed", null, null),
        member("Cy Abe", null, 9),
        member("Bo Moore", null, 1),
        member("Beta unplaced", "beta", null),
      ]),
    ).toEqual(["Beta unplaced", "Cy Abe", "Bo Moore", "Ann Zed"]);
  });

  test("a class nobody placed reads A to Z by last name, ignoring case (decision 2)", () => {
    expect(
      sorted([
        member("Al zed", "alpha", null),
        member("Bob young", "alpha", null),
        member("Cy Adams", "alpha", null),
        member("Prince", "alpha", null),
      ]),
    ).toEqual(["Cy Adams", "Prince", "Bob young", "Al zed"]);
  });

  test("stored last names win over the split of the display name", () => {
    const vanBuren = {
      display_name: "Martin Van Buren",
      first_name: "Martin",
      last_name: "Van Buren",
      pledge_class_id: "alpha",
      fraternal_position: null,
    };
    // Split from display_name, "Buren" would sort before "Smith".
    expect(
      [member("Al Smith", "alpha", null), vanBuren]
        .sort(fraternalOrderComparator(CLASSES))
        .map((entry) => entry.display_name),
    ).toEqual(["Al Smith", "Martin Van Buren"]);
  });

  test("an equal place falls back to last name", () => {
    expect(
      sorted([member("Al Zed", "alpha", 3), member("Bo Abe", "alpha", 3)]),
    ).toEqual(["Bo Abe", "Al Zed"]);
  });

  test("a typed order number no longer decides anything", () => {
    expect(
      [
        { ...member("Al Zed", "alpha", null), order_number: 1 },
        { ...member("Bo Abe", "alpha", null), order_number: 2 },
      ]
        .sort(fraternalOrderComparator(CLASSES))
        .map((entry) => entry.display_name),
    ).toEqual(["Bo Abe", "Al Zed"]);
  });

  test("a member with no name sorts by the label their row shows, not as blank", () => {
    const comparator = fraternalOrderComparator(CLASSES);
    const unnamed = {
      display_name: "  ",
      user_id: "zzz99999-0000",
      pledge_class_id: null,
      fraternal_position: null,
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
  test("false for a chapter with no classes: it reads A to Z (decision 10)", () => {
    expect(usesFraternalOrder([])).toBe(false);
    expect(usesFraternalOrder(undefined)).toBe(false);
  });

  test("true once the chapter has a class, even with nobody in it", () => {
    expect(usesFraternalOrder(CLASSES)).toBe(true);
  });
});

describe("fraternalRank (#6529)", () => {
  function ranked(
    user_id: string,
    pledge_class_id: string | null,
    fraternal_position: number | null,
    is_alumni = false,
  ) {
    return {
      user_id,
      display_name: user_id,
      pledge_class_id,
      fraternal_position,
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

  test("a shared place in one class is placed by name; no number is shared", () => {
    const ranks = fraternalRank(
      [
        ranked("Zed", "alpha", 1),
        ranked("Abe", "alpha", 1),
        ranked("Unplaced", "alpha", null),
      ],
      CLASSES,
    );
    expect([...ranks]).toEqual([
      ["Abe", 1],
      ["Zed", 2],
      ["Unplaced", 3],
    ]);
  });

  test("a member without a user id is skipped", () => {
    expect(
      fraternalRank(
        [
          {
            display_name: "x",
            pledge_class_id: "alpha",
            fraternal_position: 1,
          },
        ],
        CLASSES,
      ).size,
    ).toBe(0);
  });
});

describe("fraternalDrop (#6529)", () => {
  const m = (
    id: string,
    pledge_class_id: string | null,
    fraternal_position: number | null,
    is_alumni = false,
  ) => ({
    id: `m-${id}`,
    user_id: id,
    display_name: id,
    pledge_class_id,
    fraternal_position,
    is_alumni,
  });
  const members = [
    m("Ann", "alpha", 1),
    m("Bob", "alpha", 2),
    m("Old", "alpha", 3, true),
    m("Cal", "alpha", 4),
    m("Dee", "beta", null),
    m("Eve", null, null),
  ];

  test("moves a member inside a class, actives in the drawn order, alumni after", () => {
    const drop = fraternalDrop({
      members,
      classes: CLASSES,
      userId: "Cal",
      toClassId: "alpha",
      toIndex: 0,
    });
    expect(drop?.next).toEqual([
      { id: "alpha", member_ids: ["m-Cal", "m-Ann", "m-Bob", "m-Old"] },
    ]);
    expect(drop?.before).toEqual([
      { id: "alpha", member_ids: ["m-Ann", "m-Bob", "m-Old", "m-Cal"] },
    ]);
    expect(drop?.places.get("m-Cal")).toEqual({
      pledge_class_id: "alpha",
      fraternal_position: 1,
    });
  });

  test("a drop into another class writes both classes", () => {
    const drop = fraternalDrop({
      members,
      classes: CLASSES,
      userId: "Bob",
      toClassId: "beta",
      toIndex: 1,
    });
    expect(drop?.next).toEqual([
      { id: "alpha", member_ids: ["m-Ann", "m-Old", "m-Cal"] },
      { id: "beta", member_ids: ["m-Dee", "m-Bob"] },
    ]);
  });

  test("a member with no class dropped into one writes that class alone", () => {
    const drop = fraternalDrop({
      members,
      classes: CLASSES,
      userId: "Eve",
      toClassId: "beta",
      toIndex: 0,
    });
    expect(drop?.next).toEqual([
      { id: "beta", member_ids: ["m-Eve", "m-Dee"] },
    ]);
  });

  test("null for a drop that changes nothing, or an unknown member or class", () => {
    const base = { members, classes: CLASSES };
    expect(
      fraternalDrop({ ...base, userId: "Ann", toClassId: "alpha", toIndex: 0 }),
    ).toBeNull();
    expect(
      fraternalDrop({
        ...base,
        userId: "Nobody",
        toClassId: "alpha",
        toIndex: 0,
      }),
    ).toBeNull();
    expect(
      fraternalDrop({ ...base, userId: "Ann", toClassId: "gone", toIndex: 0 }),
    ).toBeNull();
  });
});

describe("orderViewDrop (#6529)", () => {
  // Alpha: a, b · Beta: c · No class: d
  const lines: OrderViewLine[] = [
    { heading: true, classId: "alpha" },
    { heading: false },
    { heading: false },
    { heading: true, classId: "beta" },
    { heading: false },
    { heading: true, classId: null },
    { heading: false },
  ];

  test("a row lands under the heading above it, counted from that heading", () => {
    expect(orderViewDrop(lines, 2, 1)).toEqual({
      kind: "member",
      classId: "alpha",
      index: 0,
    });
    expect(orderViewDrop(lines, 1, 4)).toEqual({
      kind: "member",
      classId: "beta",
      index: 1,
    });
  });

  test("above every heading is first in the first class", () => {
    expect(orderViewDrop(lines, 4, 0)).toEqual({
      kind: "member",
      classId: "alpha",
      index: 0,
    });
  });

  test("No pledge class takes no drop and doesn't move", () => {
    expect(orderViewDrop(lines, 1, 6)).toBeNull();
    expect(orderViewDrop(lines, 5, 0)).toBeNull();
  });

  test("a heading takes the place the class headings above it count", () => {
    expect(orderViewDrop(lines, 3, 0)).toEqual({ kind: "class", place: 0 });
    expect(orderViewDrop(lines, 0, 4)).toEqual({ kind: "class", place: 1 });
  });
});
