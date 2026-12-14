import { describe, expect, it } from "vitest";
import type { ChannelAccessOption } from "./channel-access";
import {
  CHANNEL_EDIT_WORDS,
  channelAccessChoices,
  channelAccessPills,
  channelMutePicker,
  accessNamesAsOptions,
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

describe("channelMutePicker (#7899 row 5)", () => {
  const lengths = [
    { key: "hour", label: "For 1 hour", ms: 3_600_000 },
    { key: "day", label: "For 24 hours", ms: 86_400_000 },
  ];

  it("offers the lengths while no mute runs, its pill saying Off", () => {
    const mute = channelMutePicker({ mutedLabel: null, muteLengths: lengths });
    expect(mute.shown).toBe(true);
    expect(mute.placeholder).toBe(CHANNEL_EDIT_WORDS.notMuted);
    expect(mute.options.map((option) => option.label)).toEqual([
      "For 1 hour",
      "For 24 hours",
    ]);
    expect(mute.picked("day")).toBe(86_400_000);
  });

  it("puts Unmute now first while a mute runs, its pill saying when it ends", () => {
    const mute = channelMutePicker({
      mutedLabel: "Muted until 3:40 PM",
      muteLengths: lengths,
    });
    expect(mute.placeholder).toBe("Muted until 3:40 PM");
    expect(mute.options[0]).toEqual({ value: "end", label: "Unmute now" });
    expect(mute.picked("end")).toBe("end");
  });

  it("isn't drawn where the server reports no mutes", () => {
    expect(channelMutePicker({ mutedLabel: null, muteLengths: [] }).shown).toBe(
      false,
    );
  });
});
