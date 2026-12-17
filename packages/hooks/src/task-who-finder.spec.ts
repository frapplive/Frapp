import { describe, expect, it } from "vitest";
import {
  TASK_WHO_FINDER_WORDS,
  sameTaskWhoSet,
  TASK_PICKED_INVITED,
  taskFormKeep,
  taskFormWhoPicked,
  taskPickedKeep,
  taskPickedLineOf,
  taskPickedWhoHas,
  taskPickedWhoLabel,
  taskWhoChoicesIn,
  taskWhoChoicesOf,
  taskWhoSetHint,
  taskWhoSetKey,
  taskWhoSetLabel,
  taskWhoSetOf,
  toggleTaskFormWho,
  toggleTaskPickedWho,
  type TaskPickedWho,
} from "./task-who-finder";
import { taskFormDraftFrom } from "@repo/chat-core/task-form";
import {
  whoChoiceDetail,
  whoChoiceSymbol,
  whoChoicesMatching,
  withWhoLooks,
} from "./event-who-choices";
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
    { id: "rush", name: "Rush Chair", tier_id: "t-chairs", display_order: 4, color: "#8FA8FF" },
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

  it("marks each set by its kind, a role in its own colour", () => {
    const lines = taskWhoChoicesOf(directory);
    const of = (id: string) => lines.find((line) => line.id === id) as {
      mark?: string;
      color?: string | null;
    };
    expect(of("chapter").mark).toBe("chapter");
    expect(of("tier:t-exec").mark).toBe("tier");
    expect(of("group:g-fall").mark).toBe("group");
    expect(of("rush")).toMatchObject({ mark: "role", color: "#8FA8FF" });
    expect(of("president").color).toBeNull();
  });

  it("keeps the answer it holds listed, though its rules would leave it out", () => {
    const lines = taskWhoChoicesOf(directory, {
      keep: {
        sets: [
          { kind: "tier", id: "t-chairs" },
          { kind: "role", id: "nobody" },
        ],
        people: [
          { userId: "u-old", name: "Old Timer" },
          { userId: "u-sam", name: "ignored" },
        ],
      },
    });
    expect(lines.some((line) => line.id === "tier:t-chairs")).toBe(true);
    expect(lines.some((line) => line.id === "nobody")).toBe(true);
    expect(lines.filter((line) => line.id === "u-sam")).toHaveLength(1);
    expect(lines.at(-1)).toMatchObject({ id: "u-old", name: "Old Timer" });
  });

  it("names an alumnus the directory leaves out from the members read", () => {
    const read = taskWhoChoicesIn(
      directory,
      { keep: { userIds: ["u-old"] } },
      false,
      new Map([["u-old", "Old Timer"]]),
    );
    expect(read.personName("u-old")).toBe("Old Timer");
    expect(read.personName("u-sam")).toBe("Sam Lee");
    expect(read.choices.some((line) => line.id === "u-old")).toBe(true);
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
    expect(taskWhoSetLabel(exec, directory, false)).toBe("Everyone in Exec board");
    expect(taskWhoSetLabel(exec, directory, true)).toBe("Someone in Exec board");
    expect(taskWhoSetLabel({ kind: "chapter" }, directory, true)).toBe(
      "Anyone in the chapter",
    );
    expect(taskWhoSetHint(exec, directory, false)).toBe(
      "Each of 2 members gets their own copy.",
    );
    expect(taskWhoSetHint(exec, directory, true)).toBe(
      "One of 2 members takes it. It goes on Up for grabs.",
    );
    // A set the chapter's read doesn't hold yet reads as a group task's does.
    expect(taskWhoSetLabel({ kind: "role", id: "gone" }, directory, false)).toBe(
      "Everyone in a role",
    );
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
    // As the task form's chip says it, so Change before creating reads alike.
    expect(taskPickedWhoLabel(exec, () => "", directory)).toBe(
      "Everyone in Exec board",
    );
    expect(
      taskPickedWhoLabel({ kind: "nobody" }, () => "", directory),
    ).toBeNull();
  });

  it("reads Everyone invited, a set and a person off their lines", () => {
    expect(taskPickedLineOf(TASK_PICKED_INVITED)).toEqual({ kind: "invited" });
    expect(
      taskPickedLineOf({ kind: "role", id: "tier:t-exec", name: "Exec board" }),
    ).toEqual(exec);
    expect(taskPickedLineOf({ kind: "person", id: "u-sam", name: "Sam" })).toEqual({
      kind: "person",
      userId: "u-sam",
    });
    expect(taskPickedKeep(exec)).toEqual({ sets: [exec.set] });
    expect(taskPickedKeep({ kind: "people", userIds: ["u-old"] })).toEqual({
      userIds: ["u-old"],
    });
  });

  it("uses the finder's own words", () => {
    expect(TASK_WHO_FINDER_WORDS.search).toBe("Find a name, role or tier");
  });
});

describe("the task form's People finder", () => {
  const rush = { kind: "role", id: "rush", name: "Rush Chair" } as const;
  const sam = { kind: "person", id: "u-sam", name: "Sam Lee" } as const;
  const alex = { kind: "person", id: "u-alex", name: "Alex Kim" } as const;

  it("lets a set replace the people, and a person replace the set", () => {
    const withSam = toggleTaskFormWho(taskFormDraftFrom(), sam, true, false);
    expect(withSam.assigneeIds).toEqual(["u-sam"]);
    const withRush = toggleTaskFormWho(withSam, rush, true, false);
    expect(withRush).toMatchObject({
      assigneeIds: [],
      audience: { kind: "role", id: "rush" },
    });
    expect(taskFormWhoPicked(withRush, rush)).toBe(true);
    expect(taskFormWhoPicked(withRush, sam)).toBe(false);
    expect(taskFormKeep(withRush)).toEqual({
      sets: [{ kind: "role", id: "rush" }],
      userIds: [],
    });
    const back = toggleTaskFormWho(withRush, alex, true, false);
    expect(back).toMatchObject({ assigneeIds: ["u-alex"], audience: null });
    expect(toggleTaskFormWho(withRush, rush, false, false).audience).toBeNull();
  });

  it("replaces the one person on an edit", () => {
    const withSam = toggleTaskFormWho(taskFormDraftFrom(), sam, true, true);
    expect(toggleTaskFormWho(withSam, alex, true, true).assigneeIds).toEqual([
      "u-alex",
    ]);
    expect(
      toggleTaskFormWho(withSam, sam, false, true).assigneeIds,
    ).toEqual([]);
  });
});

describe("withWhoLooks", () => {
  it("gives each person line its look and leaves the sets as they are", () => {
    const lines = withWhoLooks(taskWhoChoicesOf(directory), (userId) => ({
      src: null,
      tint: null,
      color: userId === "u-sam" ? "#EF4444" : null,
      title: userId === "u-sam" ? "Treasurer" : null,
    }));
    const sam = lines.find((line) => line.id === "u-sam");
    expect(sam).toMatchObject({ look: { color: "#EF4444", title: "Treasurer" } });
    expect(lines.find((line) => line.id === "rush")).not.toHaveProperty("look");
  });
});

describe("a line's words and mark, and finding by title", () => {
  const lines = withWhoLooks(taskWhoChoicesOf(directory), (userId) => ({
    src: null,
    tint: null,
    color: null,
    title: userId === "u-sam" ? "Treasurer" : null,
  }));

  it("reads a set's reach or a person's title, and a set's symbol", () => {
    const of = (id: string) => lines.find((line) => line.id === id)!;
    expect(whoChoiceDetail(of("u-sam"))).toBe("Treasurer");
    expect(whoChoiceDetail(of("u-alex"))).toBeNull();
    expect(whoChoiceDetail(of("rush"))).toBe("1 person");
    const symbol = (id: string) =>
      whoChoiceSymbol(of(id) as Extract<(typeof lines)[number], { kind: "role" }>);
    expect(symbol("chapter")).toBe("everyone");
    expect(symbol("tier:t-exec")).toBe("tier");
    expect(symbol("rush")).toBe("people");
    expect(symbol("group:g-fall")).toBe("people");
    expect(whoChoiceSymbol(TASK_PICKED_INVITED as never)).toBe("everyone");
  });

  it("finds a person by their title as well as their name", () => {
    const ids = whoChoicesMatching(lines, "treas").map((line) => line.id);
    expect(ids).toEqual(["treasurer", "u-sam"]);
  });
});
