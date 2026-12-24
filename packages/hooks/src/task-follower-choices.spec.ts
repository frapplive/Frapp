import { describe, expect, it } from "vitest";
import { followerChoices, fromPickerOptions } from "./task-follower-choices";
import { buildWhoDirectory } from "./task-who-picker";

/**
 * From's choices (#5473, tasks.md § Following a task): the tiers, roles and
 * groups the viewer is in, never a class year or the tier holding Everyone.
 */
const roles = [
  {
    id: "everyone",
    name: "Member",
    system_key: "EVERYONE",
    tier_id: "t-all",
    display_order: 0,
  },
  { id: "pres", name: "President", tier_id: "t-exec", display_order: 1 },
  { id: "vp", name: "Vice President", tier_id: "t-exec", display_order: 2 },
  {
    id: "recruit",
    name: "Recruitment Chair",
    tier_id: "t-comm",
    display_order: 3,
  },
  { id: "chaplain", name: "Chaplain", tier_id: "t-all", display_order: 4 },
];
const groups = [
  {
    id: "g-phil",
    name: "Philanthropy",
    kind: "pledge_class",
    member_ids: ["u-viewer", "u-sam"],
  },
  {
    id: "g-formal",
    name: "Formal planning",
    kind: "pledge_class",
    member_ids: ["u-sam"],
  },
  {
    id: "g-2027",
    name: "Class of 2027",
    kind: "class_year",
    member_ids: ["u-viewer"],
  },
  {
    id: "g-music",
    name: "Music",
    kind: "major",
    member_ids: ["u-viewer"],
  },
];
const directory = buildWhoDirectory({
  members: [
    {
      user_id: "u-viewer",
      display_name: "Paul Carlson",
      role_ids: ["pres", "chaplain"],
    },
    { user_id: "u-sam", display_name: "Sam Lee", role_ids: ["vp", "recruit"] },
    { user_id: "u-alex", display_name: "Alex Kim", role_ids: [] },
  ],
  roles,
  tiers: [
    { id: "t-all", name: "Chapter", position: 0 },
    { id: "t-exec", name: "Exec board", position: 1 },
    { id: "t-comm", name: "Committees", position: 2 },
  ],
  groups,
  viewerUserId: "u-viewer",
});

describe("followerChoices", () => {
  it("lists the viewer's tiers, roles and groups, each with its count", () => {
    expect(followerChoices(directory, { roles, groups })).toEqual([
      {
        entry: "tier:t-exec",
        kind: "tier",
        name: "Exec board",
        count: 2,
        heading: "Tiers",
      },
      {
        entry: "role:chaplain",
        kind: "role",
        name: "Chaplain",
        count: 1,
        heading: "Roles",
      },
      {
        entry: "role:pres",
        kind: "role",
        name: "President",
        count: 1,
        heading: "Roles",
      },
      {
        entry: "group:g-phil",
        kind: "group",
        name: "Philanthropy",
        count: 2,
        heading: "Classes",
      },
    ]);
  });

  it("heads the classes with the chapter's own word (#8818)", () => {
    const choices = followerChoices(directory, {
      roles,
      groups,
      classTerm: "Line",
    });
    expect(choices.at(-1)?.heading).toBe("Line");
  });

  it("keeps a class the viewer isn't in under the same word as theirs (#8818)", () => {
    const choices = followerChoices(directory, {
      roles,
      groups,
      classTerm: "Line",
    });
    const formal = "group:7d9f3c1e-5b2a-4c8d-9e6f-1a2b3c4d5e6f";
    expect(
      fromPickerOptions(choices, formal, "Formal planning").slice(-2),
    ).toEqual([
      { value: "group:g-phil", label: "Philanthropy", detail: "Line · 2" },
      { value: formal, label: "Formal planning", detail: "Line" },
    ]);
  });

  it("offers nothing to someone Tasks leaves out, and doesn't count them (#8816)", () => {
    const off = [
      ...roles,
      {
        id: "abroad",
        name: "Studying abroad",
        display_order: 5,
        included_in_tasks: false,
      },
    ];
    const seenBy = (viewerUserId: string) =>
      followerChoices(
        buildWhoDirectory({
          members: [
            { user_id: "u-pat", display_name: "Pat", role_ids: ["vp"] },
            {
              user_id: "u-cam",
              display_name: "Cam",
              role_ids: ["vp", "abroad"],
            },
          ],
          roles: off,
          groups,
          viewerUserId,
        }),
        { roles: off, groups },
      );
    expect(seenBy("u-cam")).toEqual([]);
    expect(seenBy("u-pat").map((each) => [each.name, each.count])).toEqual([
      ["Vice President", 1],
    ]);
  });

  it("offers nothing before the viewer is known", () => {
    const anonymous = buildWhoDirectory({
      members: [
        { user_id: "u-sam", display_name: "Sam Lee", role_ids: ["vp"] },
      ],
      roles,
      groups,
      viewerUserId: null,
    });
    expect(followerChoices(anonymous, { roles, groups })).toEqual([]);
  });
});
