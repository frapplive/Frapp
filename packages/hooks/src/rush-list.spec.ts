import { describe, expect, it } from "vitest";
import {
  RUSH_LIST_DEFAULT_SORT,
  rushGiveToChoices,
  rushListNextSort,
  rushListSorted,
} from "./rush-list";

const STAGES = [
  { key: "new", category: "new" as const, position: 0 },
  { key: "met", category: "met" as const, position: 1 },
  { key: "closed", category: "closed" as const, position: 2 },
];
const TODAY = "2026-12-09";

function row(id: string, over: Record<string, unknown> = {}) {
  return {
    id,
    display_name: id,
    stage: "new",
    rating_average: null,
    owner_name: null,
    created_at: "2026-11-01T12:00:00Z",
    closed_reason: null,
    bid_state: "none",
    last_contact_on: TODAY,
    follow_up_on: null,
    ...over,
  } as Parameters<typeof rushListSorted>[0][number] & { id: string };
}

const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

describe("rushListNextSort", () => {
  it("flips the same column, and starts a day or rating latest first", () => {
    expect(rushListNextSort(RUSH_LIST_DEFAULT_SORT, "added")).toEqual({
      key: "added",
      dir: "asc",
    });
    expect(rushListNextSort(RUSH_LIST_DEFAULT_SORT, "name").dir).toBe("asc");
    expect(rushListNextSort(RUSH_LIST_DEFAULT_SORT, "last_contact").dir).toBe(
      "desc",
    );
  });
});

describe("rushListSorted", () => {
  it("puts the newest first by default", () => {
    const rows = [
      row("a", { created_at: "2026-11-01T12:00:00Z" }),
      row("b", { created_at: "2026-11-03T12:00:00Z" }),
      row("c", { created_at: "2026-11-02T12:00:00Z" }),
    ];
    expect(
      ids(rushListSorted(rows, STAGES, RUSH_LIST_DEFAULT_SORT, 7, TODAY)),
    ).toEqual(["b", "c", "a"]);
  });

  it("puts nobody last on Owner, and the stale first on Follow-up", () => {
    const rows = [
      row("none"),
      row("zed", { owner_name: "Zed" }),
      row("amy", { owner_name: "Amy" }),
    ];
    expect(
      ids(rushListSorted(rows, STAGES, { key: "owner", dir: "asc" }, 7, TODAY)),
    ).toEqual(["amy", "zed", "none"]);

    const work = [
      row("quiet"),
      row("planned", { follow_up_on: "2026-12-12" }),
      row("stale", { last_contact_on: "2026-11-01" }),
    ];
    expect(
      ids(
        rushListSorted(
          work,
          STAGES,
          { key: "follow_up", dir: "asc" },
          7,
          TODAY,
        ),
      ),
    ).toEqual(["stale", "planned", "quiet"]);
  });

  it("orders by the board's columns", () => {
    const rows = [
      row("c", { stage: "closed" }),
      row("j", { bid_state: "accepted" }),
      row("g", { bid_state: "extended" }),
      row("m", { stage: "met" }),
      row("n"),
    ];
    expect(
      ids(rushListSorted(rows, STAGES, { key: "stage", dir: "asc" }, 7, TODAY)),
    ).toEqual(["n", "m", "g", "j", "c"]);
  });

  it("orders closed reasons by the words the column shows, none last", () => {
    const rows = [
      row("open"),
      row("no", { closed_reason: "not_interested", bid_state: "declined" }),
      row("passed", { closed_reason: "chapter_passed" }),
    ];
    expect(
      ids(
        rushListSorted(
          rows,
          STAGES,
          { key: "closed_reason", dir: "asc" },
          7,
          TODAY,
        ),
      ),
    ).toEqual(["passed", "no", "open"]);
  });
});

describe("rushGiveToChoices", () => {
  const members = [
    { user_id: "me", display_name: "Cole" },
    { user_id: "u2", display_name: "Adrian" },
  ];
  const manage = { add: true, manage: true };
  const add = { add: true, manage: false };

  it("offers a manager everyone but the owner, then nobody", () => {
    expect(
      rushGiveToChoices(
        { owner_id: "u2", user_id: null },
        members,
        manage,
        "me",
      ),
    ).toEqual([
      { ownerId: "me", ownerName: "Cole", label: "Cole (you)" },
      { ownerId: null, ownerName: null, label: "No owner" },
    ]);
  });

  it("lets rush:add claim an unowned prospect or let go of their own, nothing else", () => {
    expect(
      rushGiveToChoices({ owner_id: null, user_id: null }, members, add, "me"),
    ).toEqual([{ ownerId: "me", ownerName: "Cole", label: "Cole (you)" }]);
    expect(
      rushGiveToChoices({ owner_id: "me", user_id: null }, members, add, "me"),
    ).toEqual([{ ownerId: null, ownerName: null, label: "No owner" }]);
    expect(
      rushGiveToChoices({ owner_id: "u2", user_id: null }, members, add, "me"),
    ).toEqual([]);
    expect(
      rushGiveToChoices({ owner_id: null, user_id: "me" }, members, add, "me"),
    ).toEqual([]);
  });
});
