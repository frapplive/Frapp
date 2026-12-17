import { describe, expect, it } from "vitest";
import {
  TASK_WHO_FINDER_WORDS,
  sameTaskWhoSet,
  taskPickedWhoHas,
  taskPickedWhoLabel,
  taskWhoChoicesOf,
  taskWhoSetChip,
  taskWhoSetHint,
  taskWhoSetKey,
  taskWhoSetName,
  taskWhoSetOf,
  toggleTaskPickedWho,
  type TaskPickedWho,
} from "./task-who-finder";
import { buildWhoDirectory, EVERYONE_IN_CHAPTER } from "./task-who-picker";

/**
 * The task finder's lines (2026-12-17, Paul: "when I am searching for
 * people to assign the tasks to, I don't have a way to pick roles or
 * tiers"): the chapter, its tiers and roles, its classes, then its people,
 * and a set and people replace each other.
 */
const directory = buildWhoDirectory({
  viewerUserId: "u-viewer",
  members: [
    { user_id: "u-sam", display_name: "Sam Lee", role_ids: ["treasurer"] },
    { user_id: "u-viewer", display_name: "Paul Carlson", role_ids: ["president"] },
    { user_id: "u-alex", display_name: "Alex Kim", role_ids: ["rush"] },
    { user_id: "u-old", display_name: "Old Timer", role_ids: ["rush"], is_alumni: true },
  ],
  roles: [
    { id: "everyone", name: "Everyone", system_key: "EVERYONE", display_order: 0 },
    { id: "alumni", name: "Alumni", system_key: "ALUMNI", display_order: 1 },
    { id: "president", name: "President", tier_id: "t-exec", display_order: 2 },
    { id: "treasurer", name: "Treasurer", tier_id: "t-exec", display_order: 3 },
    { id: "rush", name: "Rush Chair", tier_id: "t-chairs", display_order: 4 },
    { id: "nobody", name: "Scholarship", tier_id: null, display_order: 5 },
  ],
  tiers: [
    { id: "t-exec", name: "Exec board", position: 1 },
    { id: "t-chairs", name: "Chairs", position: 2 },
  ],
  groups: [{ id: "g-fall", name: "Fall 2026", member_ids: ["u-sam", "u-alex"] }],
});

describe("taskWhoChoicesOf", () => {
  it("lists the chapter, tiers, roles, classes, then people, each under a heading", () => {
    const lines = taskWhoChoicesOf(directory);
    expect(lines.map((line) => [line.id, line.name, line.section])).toEqual([
      ["chapter", EVERYONE_IN_CHAPTER, "Roles and tiers"],
      // A tier of two roles is offered whole; a tier of one is that role.
      ["tier:t-exec", "Exec board", "Roles and tiers"],
      ["president", "President", "Roles and tiers"],
      ["treasurer", "Treasurer", "Roles and tiers"],
      ["rush", "Rush Chair", "Roles and tiers"],
      ["group:g-fall", "Fall 2026", "Classes and majors"],
      ["u-viewer", "Paul Carlson", "People"],
      ["u-alex", "Alex Kim", "People"],
      ["u-sam", "Sam Lee", "People"],
    ]);
  });

  it("says how many each set reaches, alumni left out, and leaves out an empty set", () => {
    const lines = taskWhoChoicesOf(directory);
    const detail = (id: string) =>
      lines.find((line) => line.id === id)?.kind === "role"
        ? (lines.find((line) => line.id === id) as { detail?: string }).detail
        : undefined;
    expect(detail("chapter")).toBe("3 people");
    expect(detail("tier:t-exec")).toBe("Tier · 2 people");
    expect(detail("rush")).toBe("1 person");
    expect(lines.some((line) => line.id === "nobody")).toBe(false);
    expect(lines.some((line) => line.id === "everyone" || line.id === "alumni")).toBe(false);
  });

  it("lists people alone without sets, and no chapter line where asked", () => {
    expect(
      taskWhoChoicesOf(directory, { sets: false }).every(
        (line) => line.kind === "person",
      ),
    ).toBe(true);
    expect(
      taskWhoChoicesOf(directory, { chapter: false }).some(
        (line) => line.id === "chapter",
      ),
    ).toBe(false);
  });
});

describe("a set's key, name and words", () => {
  it("reads a line back as its set, and a person as none", () => {
    for (const set of [
      { kind: "chapter" },
      { kind: "tier", id: "t-exec" },
      { kind: "group", id: "g-fall" },
      { kind: "role", id: "rush" },
    ] as const) {
      expect(
        taskWhoSetOf({ kind: "role", id: taskWhoSetKey(set), name: "" }),
      ).toEqual(set);
    }
    expect(taskWhoSetOf({ kind: "person", id: "u-sam", name: "Sam" })).toBeNull();
    expect(sameTaskWhoSet({ kind: "role", id: "rush" }, { kind: "role", id: "rush" })).toBe(true);
    expect(sameTaskWhoSet({ kind: "role", id: "rush" }, null)).toBe(false);
  });

  it("names a set on People's chip, and says who gets it", () => {
    const exec = { kind: "tier", id: "t-exec" } as const;
    expect(taskWhoSetName(exec, directory)).toBe("Exec board");
    expect(taskWhoSetChip(exec, directory, false)).toBe("Everyone in Exec board");
    expect(taskWhoSetChip(exec, directory, true)).toBe("Someone in Exec board");
    expect(taskWhoSetChip({ kind: "chapter" }, directory, true)).toBe(
      "Anyone in the chapter",
    );
    expect(taskWhoSetHint(exec, directory, false)).toBe(
      "Each of 2 members gets their own copy.",
    );
    expect(taskWhoSetHint(exec, directory, true)).toBe(
      "One of 2 members takes it. It goes on Up for grabs.",
    );
    // A set the chapter's read doesn't hold yet still reads as something.
    expect(taskWhoSetName({ kind: "role", id: "gone" }, directory)).toBe("Role");
  });
});

describe("the suggested-task chip's picks", () => {
  const exec = { kind: "set", set: { kind: "tier", id: "t-exec" } } as const;

  it("lets a set replace the people, and a person replace the set", () => {
    const people: TaskPickedWho = { kind: "people", userIds: ["u-sam"] };
    const set = toggleTaskPickedWho(people, exec, true);
    expect(set).toEqual(exec);
    expect(taskPickedWhoHas(set, exec)).toBe(true);
    expect(taskPickedWhoHas(set, { kind: "person", userId: "u-sam" })).toBe(false);
    expect(
      toggleTaskPickedWho(set, { kind: "person", userId: "u-alex" }, true),
    ).toEqual({ kind: "people", userIds: ["u-alex"] });
    expect(toggleTaskPickedWho(set, exec, false)).toEqual({ kind: "nobody" });
  });

  it("names the set on the chip", () => {
    expect(taskPickedWhoLabel(exec, () => "", directory)).toBe("Exec board");
    expect(
      taskPickedWhoLabel({ kind: "nobody" }, () => "", directory),
    ).toBeNull();
  });

  it("uses the finder's own words", () => {
    expect(TASK_WHO_FINDER_WORDS.search).toBe("Find a name, role or tier");
  });
});
