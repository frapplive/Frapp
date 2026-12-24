import { describe, expect, it } from "vitest";
import { NO_BASE_ROLE_ENTRY } from "@repo/validation";
import {
  TASK_WHO_FINDER_WORDS,
  sameTaskWhoSet,
  TASK_PICKED_INVITED,
  taskFormKeep,
  taskFormLeftOut,
  taskFormWhoPicked,
  taskLeftOutLabel,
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
import {
  taskFormDraftFrom,
  withTaskFormAudience,
  withTaskFormLeftOut,
  withTaskFormPerson,
} from "@repo/chat-core/task-form";
import {
  whoChoiceDetail,
  whoChoiceSymbol,
  whoChoicesMatching,
  withWhoLooks,
} from "./event-who-choices";
import {
  buildWhoDirectory,
  EVERYONE_IN_CHAPTER,
  type WhoLeftOut,
} from "./task-who-picker";

/**
 * The task finder's lines (2026-12-17, Paul: "when I am searching for
 * people to assign the tasks to, I don't have a way to pick roles or
 * tiers"): the chapter, its tiers and roles, its classes, then its people,
 * and a set and people replace each other.
 */
const directory = buildWhoDirectory({
  viewerUserId: "u-viewer",
  members: [
    {
      user_id: "u-sam",
      display_name: "Sam Lee",
      role_ids: ["actives", "treasurer"],
    },
    {
      user_id: "u-viewer",
      display_name: "Pat Rivers",
      role_ids: ["actives", "president"],
    },
    {
      user_id: "u-alex",
      display_name: "Alex Kim",
      role_ids: ["actives", "rush"],
    },
    { user_id: "u-old", display_name: "Old Timer", role_ids: ["alumni"] },
    { user_id: "u-new", display_name: "Bo Reyes", role_ids: [] },
  ],
  roles: [
    {
      id: "everyone",
      name: "Everyone",
      system_key: "EVERYONE",
      display_order: 0,
    },
    {
      id: "alumni",
      name: "Alumni",
      system_key: "ALUMNI",
      display_order: 1,
      included_in_tasks: false,
    },
    { id: "president", name: "President", tier_id: "t-exec", display_order: 2 },
    { id: "treasurer", name: "Treasurer", tier_id: "t-exec", display_order: 3 },
    {
      id: "rush",
      name: "Rush Chair",
      tier_id: "t-chairs",
      display_order: 4,
      color: "#8FA8FF",
    },
    { id: "nobody", name: "Scholarship", tier_id: null, display_order: 5 },
    { id: "actives", name: "Actives", system_key: "MEMBER", display_order: 6 },
  ],
  tiers: [
    { id: "t-exec", name: "Exec board", position: 1 },
    { id: "t-chairs", name: "Chairs", position: 2 },
  ],
  groups: [
    { id: "g-fall", name: "Fall 2026", member_ids: ["u-sam", "u-alex"] },
  ],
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
      ["alumni", "Alumni", "Roles and tiers"],
      ["actives", "Actives", "Roles and tiers"],
      ["group:g-fall", "Fall 2026", "Classes and majors"],
      ["u-viewer", "Pat Rivers", "People"],
      ["u-alex", "Alex Kim", "People"],
      ["u-new", "Bo Reyes", "People"],
      ["u-old", "Old Timer", "People"],
      ["u-sam", "Sam Lee", "People"],
    ]);
  });

  it("says how many each set reaches, and leaves out an empty set", () => {
    const lines = taskWhoChoicesOf(directory);
    const detail = (id: string) =>
      lines.find((line) => line.id === id)?.kind === "role"
        ? (lines.find((line) => line.id === id) as { detail?: string }).detail
        : undefined;
    // Everyone is whom Tasks includes; Alumni is still a role to pick.
    expect(detail("chapter")).toBe("3 people");
    expect(detail("alumni")).toBe("1 person");
    expect(detail("tier:t-exec")).toBe("Tier · 2 people");
    expect(detail("rush")).toBe("1 person");
    expect(lines.some((line) => line.id === "nobody")).toBe(false);
    expect(lines.some((line) => line.id === "everyone")).toBe(false);
  });

  it("says no number for the chapter while its roles aren't read", () => {
    const roster = buildWhoDirectory({
      viewerUserId: null,
      roster: [{ user_id: "u-sam", display_name: "Sam Lee" }],
    });
    const chapter = taskWhoChoicesOf(roster).find(
      (line) => line.id === "chapter",
    );
    expect(chapter).toMatchObject({ name: EVERYONE_IN_CHAPTER });
    expect(chapter).not.toHaveProperty("detail");
  });

  it("marks each set by its kind, a role in its own colour", () => {
    const lines = taskWhoChoicesOf(directory);
    const of = (id: string) =>
      lines.find((line) => line.id === id) as {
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
          { userId: "u-gone", name: "Gone Member" },
          { userId: "u-sam", name: "ignored" },
        ],
      },
    });
    expect(lines.some((line) => line.id === "tier:t-chairs")).toBe(true);
    expect(lines.some((line) => line.id === "nobody")).toBe(true);
    expect(lines.filter((line) => line.id === "u-sam")).toHaveLength(1);
    expect(lines.at(-1)).toMatchObject({ id: "u-gone", name: "Gone Member" });
  });

  it("lists and names an alum like anyone else", () => {
    const read = taskWhoChoicesIn(directory, { keep: { userIds: ["u-old"] } });
    expect(read.personName("u-old")).toBe("Old Timer");
    expect(read.choices.filter((line) => line.id === "u-old")).toHaveLength(1);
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
    expect(
      taskWhoSetOf({ kind: "person", id: "u-sam", name: "Sam" }),
    ).toBeNull();
    expect(
      sameTaskWhoSet(
        { kind: "role", id: "rush" },
        { kind: "role", id: "rush" },
      ),
    ).toBe(true);
    expect(sameTaskWhoSet({ kind: "role", id: "rush" }, null)).toBe(false);
  });

  it("names a set on People's chip, and says who gets it", () => {
    const exec = { kind: "tier", id: "t-exec" } as const;
    expect(taskWhoSetLabel(exec, directory, false)).toBe(
      "Everyone in Exec board",
    );
    expect(taskWhoSetLabel(exec, directory, true)).toBe(
      "Someone in Exec board",
    );
    expect(taskWhoSetLabel({ kind: "chapter" }, directory, true)).toBe(
      "Anyone in the chapter",
    );
    expect(taskWhoSetHint(exec, directory, false)).toBe("2 members");
    expect(taskWhoSetHint(exec, directory, true)).toBe("One of 2 members");
    // A set the chapter's read doesn't hold yet reads as a group task's does.
    expect(
      taskWhoSetLabel({ kind: "role", id: "gone" }, directory, false),
    ).toBe("Everyone in a role");
  });
});

describe("the suggested-task chip's picks", () => {
  const exec = { kind: "set", set: { kind: "tier", id: "t-exec" } } as const;

  it("lets a set replace the people, and a person replace the set", () => {
    const people: TaskPickedWho = { kind: "people", userIds: ["u-sam"] };
    const set = toggleTaskPickedWho(people, exec, true);
    expect(set).toEqual(exec);
    expect(taskPickedWhoHas(set, exec)).toBe(true);
    expect(taskPickedWhoHas(set, { kind: "person", userId: "u-sam" })).toBe(
      false,
    );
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
    expect(
      taskPickedLineOf({ kind: "person", id: "u-sam", name: "Sam" }),
    ).toEqual({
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
    const withSam = toggleTaskFormWho(taskFormDraftFrom(), sam, true);
    expect(withSam.assigneeIds).toEqual(["u-sam"]);
    const withRush = toggleTaskFormWho(withSam, rush, true);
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
    const back = toggleTaskFormWho(withRush, alex, true);
    expect(back).toMatchObject({ assigneeIds: ["u-alex"], audience: null });
    expect(toggleTaskFormWho(withRush, rush, false).audience).toBeNull();
  });

  it("replaces the one person on an edit", () => {
    const withSam = toggleTaskFormWho(taskFormDraftFrom(), sam, true, {
      oneOnly: true,
    });
    expect(
      toggleTaskFormWho(withSam, alex, true, { oneOnly: true }).assigneeIds,
    ).toEqual(["u-alex"]);
    expect(
      toggleTaskFormWho(withSam, sam, false, { oneOnly: true }).assigneeIds,
    ).toEqual([]);
  });
});

describe("Left out, under People (#8816)", () => {
  const everyone = withTaskFormAudience(taskFormDraftFrom(), {
    kind: "chapter",
  });
  const alumni = { kind: "role", id: "alumni", name: "Alumni" } as const;
  const labels = (each: readonly WhoLeftOut[]) => each.map(taskLeftOutLabel);

  it("lists whom Everyone leaves out, and who was added", () => {
    const first = taskFormLeftOut(everyone, directory)!;
    expect(labels(first.out)).toEqual(["Alumni 1", "No base role 1"]);
    expect(first.added).toEqual([]);
    const added = withTaskFormLeftOut(everyone, "alumni", true);
    const then = taskFormLeftOut(added, directory)!;
    expect(labels(then.added)).toEqual(["Alumni 1"]);
    expect(labels(then.out)).toEqual(["No base role 1"]);
    expect(labels(then.listed)).toEqual(["Alumni 1", "No base role 1"]);
  });

  it("lists them for a task up for grabs to anyone", () => {
    const grabs = { ...taskFormDraftFrom(), upForGrabs: true };
    expect(labels(taskFormLeftOut(grabs, directory)!.out)).toEqual([
      "Alumni 1",
      "No base role 1",
    ]);
  });

  it("has nothing to say for a role or a person, or where nobody is left out", () => {
    const rush = withTaskFormAudience(everyone, { kind: "role", id: "rush" });
    expect(taskFormLeftOut(rush, directory)).toBeNull();
    expect(
      taskFormLeftOut(withTaskFormPerson(everyone, "u-old"), directory),
    ).toBeNull();
    const open = buildWhoDirectory({
      viewerUserId: null,
      members: [{ user_id: "u-sam", display_name: "Sam Lee", role_ids: [] }],
      roles: [],
    });
    expect(taskFormLeftOut(everyone, open)).toBeNull();
  });

  it("keeps an added role listed after it was deleted, so it can go", () => {
    const stale = withTaskFormLeftOut(everyone, "gone-role", true);
    expect(labels(taskFormLeftOut(stale, directory)!.added)).toEqual([
      "Removed role",
    ]);
  });

  it("ticks a role added to Everyone in the finder, and puts it back", () => {
    const added = withTaskFormLeftOut(everyone, "alumni", true);
    expect(taskFormWhoPicked(added, alumni)).toBe(true);
    expect(toggleTaskFormWho(added, alumni, false)).toEqual(everyone);
  });

  it("lists members with no base role only while they are added, to tick off", () => {
    const line = (draft: typeof everyone) =>
      taskWhoChoicesIn(directory, { keep: taskFormKeep(draft) }).choices.find(
        (choice) => choice.id === NO_BASE_ROLE_ENTRY,
      );
    expect(line(everyone)).toBeUndefined();
    const added = withTaskFormLeftOut(everyone, NO_BASE_ROLE_ENTRY, true);
    const none = line(added)!;
    expect(none).toMatchObject({ name: "No base role", detail: "1 person" });
    expect(taskFormWhoPicked(added, none)).toBe(true);
    expect(toggleTaskFormWho(added, none, false)).toEqual(everyone);
  });

  it.each([alumni, { kind: "role", id: "rush", name: "Rush Chair" } as const])(
    "narrows Everyone to $name ticked in the finder",
    (role) => {
      expect(toggleTaskFormWho(everyone, role, true).audience).toEqual({
        kind: "role",
        id: role.id,
      });
    },
  );

  it("picks Alumni alone when nothing was picked", () => {
    expect(
      toggleTaskFormWho(taskFormDraftFrom(), alumni, true).audience,
    ).toEqual({ kind: "role", id: "alumni" });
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
    expect(sam).toMatchObject({
      look: { color: "#EF4444", title: "Treasurer" },
    });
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
      whoChoiceSymbol(
        of(id) as Extract<(typeof lines)[number], { kind: "role" }>,
      );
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
