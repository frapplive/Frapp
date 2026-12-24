import { describe, expect, it } from "vitest";
import {
  NO_BASE_ROLE_ENTRY,
  TASK_AUDIENCE_COPY,
  taskWhoChapter,
  taskWhoRequest,
  type TaskWho,
  type TaskWhoTarget,
} from "@repo/validation";
import { memberFallbackLabel } from "./display-names";
import {
  buildWhoDirectory,
  chapterTick,
  OTHER_ROLES_HEADING,
  personName,
  personTicked,
  pickerMode,
  ROLES_HEADING,
  setTick,
  tickedIds,
  toggleChapter,
  togglePerson,
  toggleSet,
  whoFromIds,
  whoHint,
  whoLabel,
  whoMatches,
  withMode,
} from "./task-who-picker";

/**
 * The Who picker's rules (tasks.md § The Who picker), apart from web's popover
 * and the phone's sheet: who it lists, what a tick does, and the words it
 * says.
 */
const directory = buildWhoDirectory({
  viewerUserId: "u-viewer",
  members: [
    {
      user_id: "u-sam",
      display_name: "Sam Lee",
      role_ids: ["actives", "recruit"],
    },
    {
      user_id: "u-viewer",
      display_name: "Pat Rivers",
      role_ids: ["actives", "exec"],
    },
    {
      user_id: "u-alex",
      display_name: "Alex Kim",
      role_ids: ["actives", "recruit"],
    },
    // Everyone leaves Alumni out; their role and their name still reach them.
    {
      user_id: "u-old",
      display_name: "Old Timer",
      role_ids: ["alumni", "loose"],
    },
    { user_id: "u-blank", display_name: "  ", role_ids: ["actives"] },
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
    { id: "actives", name: "Actives", system_key: "MEMBER", display_order: 6 },
    { id: "exec", name: "President", tier_id: "t-exec", display_order: 2 },
    {
      id: "recruit",
      name: "Recruitment Committee",
      tier_id: "t-comm",
      display_order: 3,
    },
    { id: "loose", name: "Historian", tier_id: null, display_order: 4 },
    { id: "empty", name: "Scholarship", tier_id: "t-exec", display_order: 5 },
  ],
  tiers: [
    { id: "t-comm", name: "Committees", position: 2 },
    { id: "t-exec", name: "Executive Board", position: 1 },
    { id: "t-none", name: "Chairs", position: 3 },
  ],
  groups: [
    {
      id: "g-phil",
      name: "Philanthropy",
      kind: "pledge_class",
      member_ids: ["u-sam", "u-old"],
    },
    {
      id: "g-auto",
      name: "Class of 2030",
      kind: "class",
      member_ids: ["u-old"],
    },
  ],
});

const RECRUIT = directory.sets.get("recruit")!;
const EMPTY_ROLE = directory.sets.get("empty")!;
const PHIL = directory.sets.get("g-phil")!;
const CHAPTER: TaskWho = { kind: "each", target: { kind: "chapter" } };
const ROLE: TaskWho = { kind: "each", target: { kind: "role", id: "recruit" } };

describe("buildWhoDirectory", () => {
  it("lists every member, the viewer first, then by name", () => {
    expect(directory.people.map((person) => person.userId)).toEqual([
      "u-viewer",
      "u-alex",
      "u-blank",
      "u-old",
      "u-sam",
    ]);
    expect(directory.byId.get("u-viewer")!.isViewer).toBe(true);
    // Everyone is whom Tasks includes, so the alum isn't in it.
    expect(directory.everyoneIds).toEqual([
      "u-viewer",
      "u-alex",
      "u-blank",
      "u-sam",
    ]);
  });

  it("names a member with no name by the shared fallback", () => {
    expect(directory.byId.get("u-blank")).toMatchObject({
      name: memberFallbackLabel("u-blank"),
      named: false,
    });
    expect(directory.byId.get("u-sam")!.named).toBe(true);
    expect(personName("u-gone", directory)).toBe(memberFallbackLabel("u-gone"));
  });

  it("leaves the Everyone role out, lists Alumni, and orders the tiers, loose roles last", () => {
    expect(directory.tiers.map((tier) => tier.name)).toEqual([
      "Executive Board",
      "Committees",
      OTHER_ROLES_HEADING,
    ]);
    expect(directory.tiers[0]!.roles.map((role) => role.name)).toEqual([
      "President",
      "Scholarship",
    ]);
    expect(directory.sets.has("everyone")).toBe(false);
    expect(directory.tiers[2]!.roles.map((role) => role.name)).toEqual([
      "Alumni",
      "Historian",
      "Actives",
    ]);
  });

  it("calls the roles plain Roles when the chapter has no tiers", () => {
    const flat = buildWhoDirectory({
      viewerUserId: null,
      members: [],
      roles: [{ id: "r", name: "Rush", display_order: 1 }],
      tiers: [],
    });
    expect(flat.tiers.map((tier) => [tier.id, tier.name])).toEqual([
      [null, ROLES_HEADING],
    ]);
  });

  it("counts everyone holding a role, and a class less whom Tasks leaves out", () => {
    // An alum holds Historian, and is in Philanthropy.
    expect(directory.sets.get("loose")!.memberIds).toEqual(["u-old"]);
    expect(RECRUIT.memberIds).toEqual(["u-alex", "u-sam"]);
    expect(PHIL.memberIds).toEqual(["u-sam"]);
    expect(EMPTY_ROLE.memberIds).toEqual([]);
  });

  it("drops a group that reaches nobody", () => {
    expect(directory.groups.map((group) => group.id)).toEqual(["g-phil"]);
  });

  it("stands the roster in for the people while members are out", () => {
    const fromRoster = buildWhoDirectory({
      roster: [{ user_id: "u-1", display_name: "Jo" }],
      viewerUserId: null,
    });
    expect(fromRoster.people.map((person) => person.name)).toEqual(["Jo"]);
    expect(fromRoster.tiers).toEqual([]);
  });
});

describe("ticking people", () => {
  it("is one person, then those people, then the chapter once everyone is in", () => {
    let who = togglePerson(null, "u-sam", "each", directory);
    expect(who).toEqual({ kind: "person", userId: "u-sam" });
    who = togglePerson(who, "u-alex", "each", directory);
    expect(who).toEqual({
      kind: "each",
      target: { kind: "people", userIds: ["u-sam", "u-alex"] },
    });
    who = togglePerson(who, "u-viewer", "each", directory);
    who = togglePerson(who, "u-blank", "each", directory);
    expect(who).toEqual(CHAPTER);
  });

  it("drops to nobody when the last one is unticked", () => {
    expect(
      togglePerson(
        { kind: "person", userId: "u-sam" },
        "u-sam",
        "each",
        directory,
      ),
    ).toBeNull();
    expect(whoFromIds([], "each", directory)).toBeNull();
  });

  it("narrows the chapter to the rest when one member is unticked", () => {
    expect(togglePerson(CHAPTER, "u-viewer", "someone", directory)).toEqual({
      kind: "someone",
      target: { kind: "people", userIds: ["u-alex", "u-blank", "u-sam"] },
    });
  });

  it("narrows a ticked role to the rest of its holders", () => {
    expect(togglePerson(ROLE, "u-alex", "each", directory)).toEqual({
      kind: "person",
      userId: "u-sam",
    });
    const big = buildWhoDirectory({
      viewerUserId: null,
      members: ["a", "b", "c", "d"].map((id) => ({
        user_id: id,
        display_name: id,
        role_ids: id === "d" ? [] : ["r"],
      })),
      roles: [{ id: "r", name: "Rush", display_order: 1 }],
    });
    expect(
      togglePerson(
        { kind: "someone", target: { kind: "role", id: "r" } },
        "b",
        "someone",
        big,
      ),
    ).toEqual({
      kind: "someone",
      target: { kind: "people", userIds: ["a", "c"] },
    });
  });
});

describe("ticking a role or group", () => {
  it("makes it the pick from nothing or from some of its own members", () => {
    expect(toggleSet(null, RECRUIT, "each", directory)).toEqual(ROLE);
    expect(
      toggleSet(
        { kind: "person", userId: "u-sam" },
        RECRUIT,
        "each",
        directory,
      ),
    ).toEqual(ROLE);
  });

  it("switches to it from the whole chapter, narrowing down the tree", () => {
    expect(
      toggleSet(
        { kind: "someone", target: { kind: "chapter" } },
        PHIL,
        "someone",
        directory,
      ),
    ).toEqual({ kind: "someone", target: { kind: "group", id: "g-phil" } });
    expect(toggleSet(CHAPTER, RECRUIT, "each", directory)).toEqual(ROLE);
  });

  it("adds its members beside someone outside it, and takes them out again", () => {
    const added = toggleSet(
      { kind: "person", userId: "u-viewer" },
      RECRUIT,
      "each",
      directory,
    );
    expect(added).toEqual({
      kind: "each",
      target: { kind: "people", userIds: ["u-viewer", "u-alex", "u-sam"] },
    });
    expect(toggleSet(added, RECRUIT, "each", directory)).toEqual({
      kind: "person",
      userId: "u-viewer",
    });
  });

  it("adds a second set's members to the first's as people", () => {
    const president = directory.sets.get("exec")!;
    expect(toggleSet(ROLE, president, "someone", directory)).toEqual({
      kind: "someone",
      target: { kind: "people", userIds: ["u-alex", "u-sam", "u-viewer"] },
    });
  });

  it("unticks the role that is the pick to nobody", () => {
    expect(toggleSet(ROLE, RECRUIT, "each", directory)).toBeNull();
  });

  it("does nothing for a role nobody holds", () => {
    const who: TaskWho = { kind: "person", userId: "u-sam" };
    expect(toggleSet(CHAPTER, EMPTY_ROLE, "each", directory)).toBe(CHAPTER);
    expect(setTick(who, EMPTY_ROLE, directory)).toBe("none");
  });
});

describe("the chapter", () => {
  it("ticks and unticks the whole chapter", () => {
    const chapter = toggleChapter(null, "each", directory);
    expect(chapter).toEqual(CHAPTER);
    expect(chapterTick(chapter, directory)).toBe("all");
    expect(chapterTick({ kind: "person", userId: "u-sam" }, directory)).toBe(
      "some",
    );
    expect(chapterTick(null, directory)).toBe("none");
    expect(toggleChapter(chapter, "each", directory)).toBeNull();
    expect(toggleChapter(ROLE, "someone", directory)).toEqual({
      kind: "someone",
      target: { kind: "chapter" },
    });
  });
});

describe("ticks", () => {
  it("reads a set's box as all, some or none of it", () => {
    expect(setTick(null, RECRUIT, directory)).toBe("none");
    expect(
      setTick({ kind: "person", userId: "u-sam" }, RECRUIT, directory),
    ).toBe("some");
    expect(setTick(ROLE, RECRUIT, directory)).toBe("all");
    expect(setTick(ROLE, PHIL, directory)).toBe("all");
    expect(
      setTick({ kind: "person", userId: "u-viewer" }, PHIL, directory),
    ).toBe("none");
    expect(setTick(CHAPTER, RECRUIT, directory)).toBe("all");
    expect(personTicked(ROLE, "u-alex", directory)).toBe(true);
    expect(personTicked(ROLE, "u-viewer", directory)).toBe(false);
  });
});

describe("the mode", () => {
  it("sets the mode on more than one person, and never on one", () => {
    const person: TaskWho = { kind: "person", userId: "u-sam" };
    expect(withMode(person, "someone")).toBe(person);
    expect(withMode(CHAPTER, "someone")).toEqual({
      kind: "someone",
      target: { kind: "chapter" },
    });
  });

  it("keeps the mode going down to one person and back up", () => {
    let held = pickerMode(
      {
        kind: "someone",
        target: { kind: "people", userIds: ["u-sam", "u-alex"] },
      },
      "each",
    );
    expect(held).toBe("someone");
    let who = togglePerson(
      {
        kind: "someone",
        target: { kind: "people", userIds: ["u-sam", "u-alex"] },
      },
      "u-alex",
      held,
      directory,
    );
    expect(who).toEqual({ kind: "person", userId: "u-sam" });
    held = pickerMode(who, held);
    expect(held).toBe("someone");
    who = togglePerson(who, "u-viewer", held, directory);
    expect(who).toEqual({
      kind: "someone",
      target: { kind: "people", userIds: ["u-sam", "u-viewer"] },
    });
  });

  it("keeps the mode when ticking a role or the chapter", () => {
    // One person shows no mode, but the picker held "someone" from before.
    const sam: TaskWho = { kind: "person", userId: "u-sam" };
    const role = toggleSet(sam, RECRUIT, pickerMode(sam, "someone"), directory);
    expect(role).toEqual({
      kind: "someone",
      target: { kind: "role", id: "recruit" },
    });
    expect(toggleChapter(role, pickerMode(role, "each"), directory)).toEqual({
      kind: "someone",
      target: { kind: "chapter" },
    });
  });

  it("sends the pick to the endpoint it needs", () => {
    expect(
      taskWhoRequest({
        kind: "someone",
        target: { kind: "role", id: "recruit" },
      }),
    ).toEqual({ endpoint: "/v1/open-tasks", fields: { role_id: "recruit" } });
    expect(
      taskWhoRequest({ kind: "each", target: { kind: "group", id: "g-phil" } }),
    ).toEqual({
      endpoint: "/v1/tasks",
      fields: { audience: "everyone", audience_group_id: "g-phil" },
    });
  });
});

describe("words", () => {
  it("labels the pick", () => {
    expect(whoLabel(null, directory)).toBeNull();
    expect(whoLabel({ kind: "person", userId: "u-sam" }, directory)).toBe(
      "Sam Lee",
    );
    expect(whoLabel(CHAPTER, directory)).toBe(TASK_AUDIENCE_COPY.everyone);
    expect(
      whoLabel({ kind: "someone", target: { kind: "chapter" } }, directory),
    ).toBe(TASK_AUDIENCE_COPY.anyone);
    expect(whoLabel(ROLE, directory)).toBe("Everyone in Recruitment Committee");
    expect(
      whoLabel(
        { kind: "someone", target: { kind: "role", id: "recruit" } },
        directory,
      ),
    ).toBe("Someone in Recruitment Committee");
    expect(
      whoLabel(
        { kind: "someone", target: { kind: "group", id: "g-phil" } },
        directory,
      ),
    ).toBe(TASK_AUDIENCE_COPY.someoneIn("Philanthropy"));
    expect(
      whoLabel(
        {
          kind: "each",
          target: { kind: "people", userIds: ["u-sam", "u-alex"] },
        },
        directory,
      ),
    ).toBe(TASK_AUDIENCE_COPY.peopleNames(["Sam", "Alex"]));
  });

  it("says how many it goes to", () => {
    expect(whoHint(ROLE, directory)).toBe(TASK_AUDIENCE_COPY.eachHint(2));
    expect(whoHint(CHAPTER, directory)).toBe(TASK_AUDIENCE_COPY.eachHint(4));
    expect(whoHint({ ...ROLE, kind: "someone" }, directory)).toBe(
      TASK_AUDIENCE_COPY.someoneHint(2),
    );
    expect(whoHint({ kind: "person", userId: "u-sam" }, directory)).toBeNull();
  });

  it("matches a search on the start of any word", () => {
    expect(whoMatches("Recruitment Committee", "comm")).toBe(true);
    expect(whoMatches("Recruitment Committee", "rec com")).toBe(true);
    expect(whoMatches("Recruitment Committee", "mittee")).toBe(false);
    expect(whoMatches("Anything", "  ")).toBe(true);
  });
});

describe("a tier as a pick (#5473)", () => {
  const EXEC = directory.sets.get("t-exec")!;
  const TIER: TaskWho = {
    kind: "each",
    target: { kind: "tier", id: "t-exec" },
  };

  it("makes each tier with roles a set of everyone holding one of them", () => {
    expect(EXEC).toMatchObject({ kind: "tier", name: "Executive Board" });
    expect(EXEC.memberIds).toEqual(["u-viewer"]);
    expect(directory.sets.get("t-comm")?.memberIds).toEqual([
      "u-alex",
      "u-sam",
    ]);
    // The roles in no tier have no set of their own.
    expect(directory.tiers.at(-1)?.set).toBeNull();
  });

  it("reaches the chapter when the tier holds the Everyone role", () => {
    const withEveryone = buildWhoDirectory({
      viewerUserId: "u-a",
      members: [
        { user_id: "u-a", display_name: "A", role_ids: ["officer"] },
        { user_id: "u-b", display_name: "B", role_ids: [] },
      ],
      roles: [
        {
          id: "everyone",
          name: "Member",
          system_key: "EVERYONE",
          tier_id: "t-all",
          display_order: 0,
        },
        { id: "officer", name: "Officer", tier_id: "t-all", display_order: 1 },
      ],
      tiers: [{ id: "t-all", name: "Members", position: 1 }],
    });
    expect(withEveryone.sets.get("t-all")?.memberIds.sort()).toEqual([
      "u-a",
      "u-b",
    ]);
    // Which the API refuses as what a task is from.
    expect(withEveryone.tiers[0]?.holdsEveryone).toBe(true);
    expect(directory.tiers.every((tier) => !tier.holdsEveryone)).toBe(true);
  });

  it("ticks, labels and sends a tier pick like a role's", () => {
    expect(toggleSet(null, EXEC, "each", directory)).toEqual(TIER);
    expect(toggleSet(TIER, EXEC, "each", directory)).toBeNull();
    expect(whoLabel(TIER, directory)).toBe("Everyone in Executive Board");
    expect(taskWhoRequest(TIER)).toEqual({
      endpoint: "/v1/tasks",
      fields: { audience: "everyone", audience_tier_id: "t-exec" },
    });
  });
});

describe("whom Everyone leaves out (#8816)", () => {
  const roles = [
    { id: "everyone", name: "Everyone", system_key: "EVERYONE" },
    {
      id: "new",
      name: "New Member",
      system_key: "NEW_MEMBER",
      display_order: 1,
    },
    { id: "actives", name: "Actives", system_key: "MEMBER", display_order: 2 },
    {
      id: "alumni",
      name: "Alumni",
      system_key: "ALUMNI",
      display_order: 3,
      included_in_tasks: false,
    },
    {
      id: "abroad",
      name: "Studying abroad",
      display_order: 4,
      included_in_tasks: false,
    },
    // Off too, and nobody holds it.
    {
      id: "leave",
      name: "On leave",
      display_order: 5,
      included_in_tasks: false,
    },
    {
      id: "house",
      name: "House Manager",
      tier_id: "t-exec",
      display_order: 6,
    },
    { id: "social", name: "Social Chair", tier_id: "t-exec", display_order: 7 },
  ];
  const members = [
    { user_id: "u-ann", display_name: "Ann", role_ids: ["actives", "house"] },
    { user_id: "u-ben", display_name: "Ben", role_ids: ["new"] },
    // A custom role with Tasks off wins over the base role beside it.
    {
      user_id: "u-cam",
      display_name: "Cam",
      role_ids: ["actives", "abroad", "social"],
    },
    { user_id: "u-dee", display_name: "Dee", role_ids: ["alumni", "house"] },
    { user_id: "u-eli", display_name: "Eli", role_ids: ["alumni"] },
    // No base role: a role in a tier is what this one holds.
    { user_id: "u-fay", display_name: "Fay", role_ids: ["social"] },
  ];
  const chapter = buildWhoDirectory({
    viewerUserId: null,
    members,
    roles,
    tiers: [{ id: "t-exec", name: "Exec board", position: 1 }],
    groups: [
      {
        id: "g-29",
        name: "Class of 2029",
        member_ids: ["u-ben", "u-cam", "u-eli", "u-fay"],
      },
    ],
  });
  const each = (target: TaskWhoTarget): TaskWho => ({ kind: "each", target });

  it("lists each left-out role with its holders, then those with no base role", () => {
    expect(chapter.everyoneKnown).toBe(true);
    expect(chapter.everyoneIds).toEqual(["u-ann", "u-ben"]);
    expect(
      chapter.leftOut.map((entry) => [
        entry.entry,
        entry.name,
        entry.memberIds,
      ]),
    ).toEqual([
      ["alumni", "Alumni", ["u-dee", "u-eli"]],
      ["abroad", "Studying abroad", ["u-cam"]],
      // Nobody is on leave, so it isn't listed.
      [NO_BASE_ROLE_ENTRY, "No base role", ["u-fay"]],
    ]);
  });

  it("reaches everyone holding a role picked by name, its switch off or not", () => {
    const reach = (id: string) =>
      tickedIds(each({ kind: "role", id }), chapter);
    expect(reach("alumni")).toEqual(["u-dee", "u-eli"]);
    expect(reach("house")).toEqual(["u-ann", "u-dee"]);
    expect(reach("social")).toEqual(["u-cam", "u-fay"]);
  });

  it("skips a Tasks-off role's holders in a tier and a class, and keeps those with no base role", () => {
    expect(tickedIds(each({ kind: "tier", id: "t-exec" }), chapter)).toEqual([
      "u-ann",
      "u-fay",
    ]);
    expect(tickedIds(each({ kind: "group", id: "g-29" }), chapter)).toEqual([
      "u-ben",
      "u-fay",
    ]);
  });

  it("adds a role or those with no base role to the chapter, and counts them", () => {
    const withAlumni = each(taskWhoChapter(["alumni"]));
    expect(tickedIds(withAlumni, chapter)).toEqual([
      "u-ann",
      "u-ben",
      "u-dee",
      "u-eli",
    ]);
    expect(whoHint(withAlumni, chapter)).toBe(TASK_AUDIENCE_COPY.eachHint(4));
    expect(
      whoHint(
        {
          kind: "someone",
          target: taskWhoChapter(["alumni", NO_BASE_ROLE_ENTRY]),
        },
        chapter,
      ),
    ).toBe(TASK_AUDIENCE_COPY.someoneHint(5));
  });

  it("is the chapter once those it means are ticked, and a named alum is a person", () => {
    expect(whoFromIds(["u-ann", "u-ben"], "each", chapter)).toEqual(
      each({ kind: "chapter" }),
    );
    expect(whoFromIds(["u-ann", "u-ben", "u-eli"], "each", chapter)).toEqual(
      each({ kind: "people", userIds: ["u-ann", "u-ben", "u-eli"] }),
    );
    expect(togglePerson(null, "u-eli", "each", chapter)).toEqual({
      kind: "person",
      userId: "u-eli",
    });
  });

  it("leaves nobody out where every switch is on and everyone has a base role", () => {
    const open = buildWhoDirectory({
      viewerUserId: null,
      members: [
        { user_id: "u-a", display_name: "A", role_ids: ["actives"] },
        { user_id: "u-b", display_name: "B", role_ids: ["alumni"] },
      ],
      roles: roles.map((role) => ({ ...role, included_in_tasks: true })),
    });
    expect(open.leftOut).toEqual([]);
    expect(open.everyoneIds).toEqual(["u-a", "u-b"]);
  });

  it("says no number for Everyone when only the roster is there", () => {
    const roster = buildWhoDirectory({
      viewerUserId: null,
      roster: members,
      roles,
    });
    expect(roster.everyoneKnown).toBe(false);
    expect(roster.people).toHaveLength(6);
    expect(roster.leftOut).toEqual([]);
    expect(whoHint(each({ kind: "chapter" }), roster)).toBeNull();
    // Roles that didn't load say nothing either.
    expect(
      buildWhoDirectory({ viewerUserId: null, members }).everyoneKnown,
    ).toBe(false);
  });
});
