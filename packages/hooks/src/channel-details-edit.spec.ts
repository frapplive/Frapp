import { describe, expect, it } from "vitest";
import type { ChannelAccessOption } from "./channel-access";
import {
  CHANNEL_EDIT_WORDS,
  channelAccessChoices,
  channelAccessPills,
  mentionRolesAsAccessOptions,
  withAccessEntry,
  withoutAccessEntry,
} from "./channel-details-edit";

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

  it("names each entry with its role's colour, keeping the list's order", () => {
    expect(channelAccessPills(["role:r1", "tier:t1"], options)).toEqual([
      { entry: "role:r1", name: "Treasurer", kind: "role", color: "#22aa55" },
      { entry: "tier:t1", name: "Actives", kind: "tier", color: null },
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
});

describe("the mention roles a member reads pills from", () => {
  it("reads rows as entries in the lists' own shape", () => {
    expect(
      mentionRolesAsAccessOptions([
        { role_id: "r1", kind: "role", name: "Treasurer", color: "#22aa55" },
        { role_id: "t1", kind: "tier", name: "Actives" },
      ]),
    ).toMatchObject([
      { entry: "role:r1", name: "Treasurer", color: "#22aa55" },
      { entry: "tier:t1", name: "Actives", color: null },
    ]);
  });

  it("skips what it can't read", () => {
    expect(mentionRolesAsAccessOptions(undefined)).toEqual([]);
    expect(mentionRolesAsAccessOptions([null, { role_id: 3 }])).toEqual([]);
  });
});

describe("what the + beside a list offers", () => {
  it("leaves out what the list holds and hidden roles, tiers first, A to Z", () => {
    expect(
      channelAccessChoices(["role:r1"], options).map((each) => each.name),
    ).toEqual(["Actives", "Chaplain", "Fall pledge class"]);
  });

  it("filters by any part of the name", () => {
    expect(
      channelAccessChoices(null, options, " chap ").map((each) => each.name),
    ).toEqual(["Chaplain"]);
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
