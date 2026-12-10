import { describe, expect, it } from "vitest";
import { classNamesById, pledgeClassRows } from "./pledge-class";

const NAMES = classNamesById([
  { id: "pc-1", name: "Alpha" },
  { id: "pc-2", name: "Beta" },
]);

function rows(input: {
  pledgeClassId?: string | null;
  classNames?: ReadonlyMap<string, string>;
  classesPending?: boolean;
}) {
  return pledgeClassRows({
    pledgeClassId: input.pledgeClassId ?? null,
    classNames: input.classNames ?? NAMES,
    classesPending: input.classesPending ?? false,
    classTerm: "Line",
  });
}

describe("pledgeClassRows (#3939, read-only since #6529)", () => {
  it("draws nothing for a member with no class", () => {
    expect(rows({})).toEqual([]);
  });

  it("labels the row with the chapter's own word, as typed", () => {
    expect(rows({ pledgeClassId: "pc-2" })).toEqual([
      { key: "class", label: "Line", value: "Beta" },
    ]);
  });

  it("says Loading until the class list answers", () => {
    expect(
      rows({
        pledgeClassId: "pc-1",
        classNames: classNamesById(null),
        classesPending: true,
      })[0]?.value,
    ).toBe("Loading");
  });

  it("says Not available for a class the list doesn't hold", () => {
    expect(rows({ pledgeClassId: "pc-gone" })[0]?.value).toBe("Not available");
    expect(
      rows({ pledgeClassId: "pc-1", classNames: classNamesById(undefined) })[0]
        ?.value,
    ).toBe("Not available");
  });
});
