import { describe, expect, it } from "vitest";
import type { ChannelAccessOption } from "./channel-access";
import {
  CHANNEL_EDIT_WORDS,
  channelAccessPills,
  channelWhoChoices,
  accessNamesAsOptions,
  toggleChannelAccessChoice,
  withAccessEntry,
  withoutAccessEntry,
} from "./channel-details-edit";
import { channelNotificationState } from "./channel-notification-level";
import { earliestMuteEnd } from "./use-chat";

const option = (
  kind: string,
  id: string,
  name: string,
  extra: Partial<ChannelAccessOption> = {},
): ChannelAccessOption => ({
  entry: `${kind}:${id}`,
  kind,
  id,
  name,
  color: null,
  tier_id: null,
  user_ids: [],
  ...extra,
});

const options = [
  option("role", "r1", "Treasurer", { color: "#22aa55" }),
  option("tier", "t1", "Actives"),
  option("group", "g1", "Fall pledge class"),
  option("role", "r2", "Chaplain"),
  option("role", "r3", "Everyone", { hidden: true }),
];

describe("a channel's role pills (#7833)", () => {
  it("draws nothing for a channel open to everyone", () => {
    expect(channelAccessPills(null, options)).toEqual([]);
  });

  it("names each entry with its role's colour, sorted tiers → roles → pledge classes → people A–Z", () => {
    const people = new Map([
      ["u-zoe", "Zoe Adams"],
      ["u-ben", "Ben Clark"],
      ["u-me", "Alex Rivera"],
    ]);
    expect(
      channelAccessPills(
        [
          "user:u-zoe",
          "role:r1",
          "tier:t1",
          "user:u-ben",
          "user:u-me",
          "group:g1",
        ],
        options,
        people,
        "u-me",
      ),
    ).toEqual([
      { entry: "tier:t1", name: "Actives", kind: "tier", color: null },
      { entry: "role:r1", name: "Treasurer", kind: "role", color: "#22aa55" },
      {
        entry: "group:g1",
        name: "Fall pledge class",
        kind: "group",
        color: null,
      },
      {
        entry: "user:u-ben",
        name: "Ben Clark",
        kind: "user",
        color: null,
        userId: "u-ben",
      },
      {
        entry: "user:u-me",
        name: "You",
        kind: "user",
        color: null,
        userId: "u-me",
      },
      {
        entry: "user:u-zoe",
        name: "Zoe Adams",
        kind: "user",
        color: null,
        userId: "u-zoe",
      },
    ]);
  });

  it("reads user:<id> names from access-names when no roster map is passed", () => {
    const withUser = [...options, option("user", "u1", "Jordan Lee")];
    expect(channelAccessPills(["user:u1"], withUser)).toEqual([
      {
        entry: "user:u1",
        name: "Jordan Lee",
        kind: "user",
        color: null,
        userId: "u1",
      },
    ]);
  });

  it("still draws an entry it can't name, so the list never looks shorter than it is", () => {
    expect(channelAccessPills(["role:gone"], options)).toEqual([
      {
        entry: "role:gone",
        name: CHANNEL_EDIT_WORDS.unknownRole,
        kind: "role",
        color: null,
      },
    ]);
  });

  it("falls back to memberLabel when a named person has an empty display_name", () => {
    const userId = "2f4a1c00-0000-4000-8000-000000000001";
    expect(
      channelAccessPills([`user:${userId}`], options, { [userId]: "" }),
    ).toEqual([
      {
        entry: `user:${userId}`,
        name: "Member 2f4a1c",
        kind: "user",
        color: null,
        userId,
      },
    ]);
  });
});

describe("WhoFinder choices and toggling for channel access (#8451)", () => {
  const people = [
    { kind: "person" as const, id: "u1", name: "Ben Clark" },
    { kind: "person" as const, id: "u2", name: "Zoe Adams" },
  ];

  it("lists non-hidden tiers, roles, classes, then people from useWhoChoices, and omits people when allowPeople is false", () => {
    const all = channelWhoChoices(options, people, { allowPeople: true });
    expect(all.map((c) => `${c.kind}:${c.id}:${c.section}`)).toEqual([
      "role:tier:t1:Tiers",
      "role:role:r2:Roles",
      "role:role:r1:Roles",
      "role:group:g1:Classes",
      "person:u1:People",
      "person:u2:People",
    ]);
    const noPeople = channelWhoChoices(options, people, { allowPeople: false });
    expect(noPeople.some((c) => c.kind === "person")).toBe(false);
    expect(noPeople).toHaveLength(4);
  });

  it("heads the classes with the chapter's own word (#8818)", () => {
    const [group] = channelWhoChoices(options, people, {
      allowPeople: false,
      classTerm: "Line",
    }).filter((c) => c.id.startsWith("group:"));
    expect(group?.section).toBe("Line");
  });

  it("toggles entries and refuses to untick the last remaining entry", () => {
    const person = { kind: "person" as const, id: "u1", name: "Ben Clark" };
    const tier = { kind: "role" as const, id: "tier:t1", name: "Actives" };
    expect(toggleChannelAccessChoice(null, person)).toEqual(["user:u1"]);
    expect(toggleChannelAccessChoice(["user:u1"], person)).toEqual(["user:u1"]);
    expect(toggleChannelAccessChoice(["user:u1"], tier)).toEqual([
      "user:u1",
      "tier:t1",
    ]);
    expect(toggleChannelAccessChoice(["user:u1", "tier:t1"], person)).toEqual([
      "tier:t1",
    ]);
  });
});

describe("the access names a member reads pills from", () => {
  it("reads rows as options in the lists' own shape", () => {
    expect(
      accessNamesAsOptions([
        { entry: "role:r1", kind: "role", name: "Treasurer", color: "#22aa55" },
        { entry: "tier:t1", kind: "tier", name: "Actives", color: null },
      ]),
    ).toMatchObject([
      { entry: "role:r1", id: "r1", name: "Treasurer", color: "#22aa55" },
      { entry: "tier:t1", id: "t1", name: "Actives", color: null },
    ]);
  });

  it("skips what it can't read", () => {
    expect(accessNamesAsOptions(undefined)).toEqual([]);
    expect(accessNamesAsOptions([null, { entry: 3 }])).toEqual([]);
  });
});

describe("adding and taking off an entry", () => {
  it("turns everyone into a list of the one added", () => {
    expect(withAccessEntry(null, "role:r1")).toEqual(["role:r1"]);
    expect(withAccessEntry(["role:r1"], "role:r1")).toEqual(["role:r1"]);
    expect(withAccessEntry(["role:r1"], "tier:t1")).toEqual([
      "role:r1",
      "tier:t1",
    ]);
  });

  it("takes one entry off", () => {
    expect(withoutAccessEntry(["role:r1", "tier:t1"], "role:r1")).toEqual([
      "tier:t1",
    ]);
  });
});

describe("a mute for a while running out (#7833)", () => {
  it("finds when the first running mute ends, to read the levels again then", () => {
    expect(earliestMuteEnd(undefined)).toBeNull();
    expect(
      earliestMuteEnd([
        { muted_until: null },
        { muted_until: "2026-12-13T20:00:00Z" },
        { muted_until: "2026-12-13T18:00:00Z" },
      ]),
    ).toBe(Date.parse("2026-12-13T18:00:00Z"));
  });

  it("stops saying muted once the time has passed, before the read comes back", () => {
    const row = {
      channel_id: "c1",
      level: "off" as const,
      set_on_channel: false,
      from_chapter_level: false,
      follow_level: "all" as const,
      follow_from_chapter_level: true,
      muted_until: "2026-12-13T18:00:00Z",
    };
    const during = channelNotificationState(
      row,
      new Date("2026-12-13T17:00:00Z"),
    );
    expect(during.mutedLabel).not.toBeNull();
    expect(during.picked).toBeNull();
    const after = channelNotificationState(
      row,
      new Date("2026-12-13T18:00:01Z"),
    );
    expect(after.mutedUntil).toBeNull();
    expect(after.mutedLabel).toBeNull();
  });
});
