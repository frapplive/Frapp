/**
 * The Directory's lists and its search words (Paul, 2026-12-17): Actives
 * under the chapter's name, New members while there are any, Alumni, All,
 * and Invited for someone who can invite.
 */
import { describe, expect, test } from "vitest";
import {
  directoryColumns,
  directoryEmptyWords,
  directorySearchWords,
  directoryViews,
} from "./directory-views";

const dir = (over: Record<string, unknown> = {}) =>
  ({
    status: "ready",
    council: false,
    split: true,
    list: "actives",
    labels: { actives: "Brothers", newMembers: "New Members" },
    counts: { actives: 18, newMembers: 6, alumni: 3, all: 31, invited: 2 },
    can: { invite: true },
    ...over,
  }) as never;

describe("directoryViews", () => {
  test("lists Brothers, New members, Alumni, All and Invited", () => {
    expect(
      directoryViews(dir()).map((v) => [v.value, v.label, v.count]),
    ).toEqual([
      ["actives", "Brothers", 18],
      ["new", "New Members", 6],
      ["alumni", "Alumni", 3],
      ["all", "All", 31],
      ["invited", "Invited", 2],
    ]);
  });

  test("says what All and Invited hold (#8315)", () => {
    const details = Object.fromEntries(
      directoryViews(dir()).map((v) => [v.value, v.detail]),
    );
    expect(details.all).toBe("Brothers and new members");
    expect(details.invited).toBe("Waiting to join");
    expect(details.actives).toBeUndefined();
  });

  test("drops New members while there are none, unless it is open", () => {
    const none = {
      counts: { actives: 18, newMembers: 0, alumni: 3, all: 25, invited: 0 },
    };
    expect(directoryViews(dir(none)).map((v) => v.value)).not.toContain("new");
    expect(
      directoryViews(dir({ ...none, list: "new" })).map((v) => v.value),
    ).toContain("new");
  });

  test("a chapter that doesn't split has Actives, Alumni and Invited", () => {
    expect(
      directoryViews(
        dir({
          split: false,
          labels: { actives: "Actives", newMembers: "New members" },
        }),
      ).map((v) => v.value),
    ).toEqual(["actives", "alumni", "invited"]);
  });
});

test("says no lists and no count until the members and roles are in", () => {
  expect(directoryViews(dir({ status: "loading" }))).toEqual([]);
  expect(directorySearchWords(dir({ status: "loading" }))).toBe("Search");
});

describe("directoryColumns", () => {
  const labels = (list: string, alumni?: boolean) =>
    directoryColumns({ list, classWord: "Line" } as never, alumni).map(
      (column) => column.label,
    );

  test("alumni have where they are and how to reach them, others their office and class (#8922)", () => {
    expect(labels("alumni")).toEqual(["Graduated", "City", "Company", "Email"]);
    expect(labels("actives")).toEqual(["Office", "Line", "Graduates"]);
    expect(labels("all")).toEqual(["Role", "Line", "Graduates"]);
  });

  test("a search's two lists each keep their own, whichever list is open", () => {
    expect(labels("actives", true)).toEqual(labels("alumni"));
    expect(labels("alumni", false)).toEqual(labels("actives"));
  });
});

describe("directorySearchWords", () => {
  test("names the open list and its count", () => {
    expect(directorySearchWords(dir())).toBe("Search 18 brothers");
    expect(directorySearchWords(dir({ list: "all" }))).toBe("Search 31 people");
    expect(directorySearchWords(dir({ list: "new" }))).toBe("Search 6 people");
    expect(directorySearchWords(dir({ list: "alumni" }))).toBe(
      "Search 3 alumni",
    );
  });
});

describe("directoryEmptyWords (#8818)", () => {
  test("says nobody is there, without a role's name", () => {
    expect(
      ["actives", "all", "new", "alumni"].map((list) =>
        directoryEmptyWords(dir({ list })),
      ),
    ).toEqual([
      "Nobody here yet.",
      "Nobody here yet.",
      "Nobody here right now.",
      "No alumni yet. Graduated members show here.",
    ]);
  });
});
